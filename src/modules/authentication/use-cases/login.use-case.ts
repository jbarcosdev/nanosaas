import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { eventBus } from '@common/events'
import { defaultRateLimitRules, RateLimiter, RateLimitScope, rateLimitKey } from '@common/rate-limit'
import { UserProps } from '@modules/users/entities'
import { UserPassword } from '@modules/users/entities/user-password.value-object'
import { UserRepository } from '@modules/users/repositories'
import { AuthEventPayload, AuthEventType } from '../helpers/auth-events'
import { SessionTokens } from '../helpers/session-tokens'
import { IssueSessionUseCase } from './issue-session.use-case'
import { ErrorMessage, HttpStatus } from '@common/error'

const DUMMY_PASSWORD_HASH = '$2b$10$Ght7KzqDJGfF.DqpStMliepgL1i.91CiIyAyqfHOzWlwGe5ipCrl6'

export interface Params extends BaseUseCaseParams {
    payload?: {
        email?: string
        password?: string
    }
    ipAddress?: string
    rateLimit?: boolean
}

export type Output = SessionTokens & { user: UserProps }

export class LoginUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly userRepository = new UserRepository(),
        private readonly issueSession = new IssueSessionUseCase(),
        private readonly rateLimiter = new RateLimiter(),
        private readonly events = eventBus,
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { email, password } = params.payload ?? {}
        const { ipAddress } = params

        if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
            this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.MISSING_FIELDS })
        }

        const limited = params.rateLimit === true
        const accountKey = rateLimitKey(RateLimitScope.LOGIN_ACCOUNT, email)
        const ipKey = ipAddress ? rateLimitKey(RateLimitScope.LOGIN_IP, ipAddress) : undefined

        if (limited) {
            const lockedFor = Math.max(await this.rateLimiter.lockedFor(accountKey), ipKey ? await this.rateLimiter.lockedFor(ipKey) : 0)
            if (lockedFor > 0) this.throwHttpError({ statusCode: HttpStatus.TOO_MANY_REQUESTS, errorMessage: ErrorMessage.TOO_MANY_ATTEMPTS, errorDetails: { retryAfterSeconds: lockedFor } })
        }

        const user = await this.userRepository.findByEmailWithPassword(email, params.scope ?? Scope.system('login: the user is not known before the credentials are checked'))
        const isValidPassword = user?.password ? await user.verifyPassword(password) : await UserPassword.compare(password, DUMMY_PASSWORD_HASH)

        if (!user?.password || !isValidPassword) {
            let locked = false

            if (limited) {
                locked = await this.rateLimiter.hit(accountKey, defaultRateLimitRules[RateLimitScope.LOGIN_ACCOUNT]) > 0
                if (ipKey) await this.rateLimiter.hit(ipKey, defaultRateLimitRules[RateLimitScope.LOGIN_IP])
            }

            await this.events.publish<AuthEventPayload>({ type: AuthEventType.LOGIN_FAILED, payload: { email, userFound: !!user, locked, ipAddress } })

            this.throwHttpError({ statusCode: HttpStatus.UNAUTHORIZED, errorMessage: ErrorMessage.INVALID_CREDENTIALS })
        }

        if (user.disabledAt) this.throwHttpError({ statusCode: HttpStatus.FORBIDDEN, errorMessage: ErrorMessage.ACCOUNT_DISABLED })

        if (limited) await this.rateLimiter.reset(accountKey)

        const tokens = await this.issueSession.execute({ user })
        const { password: _password, ...userWithoutPassword } = user.toJSON()

        await this.events.publish<AuthEventPayload>({ type: AuthEventType.LOGIN_SUCCEEDED, payload: { userId: String(user._id), ipAddress } })

        return { ...tokens, user: userWithoutPassword }
    }
}
