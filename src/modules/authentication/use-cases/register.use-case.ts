import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { getPersonalOrganization } from '@common/config'
import { Scope } from '@common/db'
import { eventBus } from '@common/events'
import { defaultRateLimitRules, RateLimiter, RateLimitScope, rateLimitKey } from '@common/rate-limit'
import { EnsurePersonalOrganizationUseCase } from '@modules/organizations/use-cases/ensure-personal-organization.use-case'
import { UserOrigin, UserProps } from '@modules/users/entities'
import { UserRepository } from '@modules/users/repositories'
import { withDefaultPreferences } from '@modules/users/helpers/default-preferences'
import { isPlaceholderEmail } from '@modules/users/helpers/placeholder-email'
import { CreateUserUseCase } from '@modules/users/use-cases/create-user.use-case'
import { authConfig } from '../helpers/auth-config'
import { AuthEventPayload, AuthEventType } from '../helpers/auth-events'
import { SessionTokens } from '../helpers/session-tokens'
import { LoginUseCase } from './login.use-case'
import { Actor } from '@common/base/actor'
import { CONTROL_FIELDS, omitPaths } from '@common/base/extension-registry'
import { userExtensions } from '@modules/users/helpers/user-extensions'
import { ErrorMessage, HttpStatus } from '@common/error'

export interface Params extends BaseUseCaseParams {
    payload?: UserProps
    ipAddress?: string
    rateLimit?: boolean
}

export type Output = SessionTokens & { user: UserProps }

export class RegisterUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly userRepository = new UserRepository(),
        private readonly createUser = new CreateUserUseCase(),
        private readonly login = new LoginUseCase(),
        private readonly ensurePersonalOrganization = new EnsurePersonalOrganizationUseCase(),
        private readonly rateLimiter = new RateLimiter(),
        private readonly events = eventBus,
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { payload, ipAddress } = params
        const { email, password } = payload ?? {}

        if (params.rateLimit && ipAddress) {
            const key = rateLimitKey(RateLimitScope.REGISTER_IP, ipAddress)
            const lockedFor = await this.rateLimiter.lockedFor(key)
            if (lockedFor > 0) this.throwHttpError({ statusCode: HttpStatus.TOO_MANY_REQUESTS, errorMessage: ErrorMessage.TOO_MANY_ATTEMPTS, errorDetails: { retryAfterSeconds: lockedFor } })
            await this.rateLimiter.hit(key, defaultRateLimitRules[RateLimitScope.REGISTER_IP])
        }

        if (typeof email !== 'string' || !email.includes('@') || typeof password !== 'string' || password.length < authConfig.minPasswordLength) {
            this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.MISSING_FIELDS })
        }

        if (isPlaceholderEmail(email)) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.INVALID_EMAIL_FORMAT })

        const scope = Scope.system('register: the user does not exist yet')
        if (await this.userRepository.findByEmailWithPassword(email, scope)) this.throwHttpError({ statusCode: HttpStatus.CONFLICT, errorMessage: ErrorMessage.EMAIL_ALREADY_REGISTERED })

        const allowed = omitPaths(payload!, [...CONTROL_FIELDS, 'role', 'properties', 'origin', 'externalId', 'disabledAt', ...userExtensions.protectedPaths()])
        const user = await this.createUser.execute({ payload: { ...allowed, origin: UserOrigin.FORM, preferences: withDefaultPreferences(allowed.preferences, params.requestContext?.situation) }, scope })

        if (getPersonalOrganization()) await this.ensurePersonalOrganization.execute({ actor: Actor.fromClaims({ userId: String(user._id) }).withProfile(user) })

        await this.events.publish<AuthEventPayload>({ type: AuthEventType.USER_REGISTERED, payload: { userId: String(user._id), ipAddress } })

        return this.login.execute({ payload: { email: email, password }, ipAddress })
    }
}
