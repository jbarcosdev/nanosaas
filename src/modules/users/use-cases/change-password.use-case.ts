import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { eventBus } from '@common/events'
import { defaultRateLimitRules, RateLimiter, RateLimitScope, rateLimitKey } from '@common/rate-limit'
import { AuthEventPayload, AuthEventType } from '@modules/authentication/helpers/auth-events'
import { RevokeUserRefreshTokensUseCase } from '@modules/authentication/use-cases/revoke-user-refresh-tokens.use-case'
import { UserPassword } from '../entities/user-password.value-object'
import { UserRepository } from '../repositories'
import { ErrorMessage, HttpStatus } from '@common/error'

export interface Params extends BaseUseCaseParams {
    id: string
    password?: string
    sessionId?: string
    requireCurrentPassword?: boolean
    currentPassword?: string
    rateLimit?: boolean
    ipAddress?: string
}

export type Output = void

export class ChangePasswordUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly userRepository = new UserRepository(),
        private readonly revokeUserRefreshTokens = new RevokeUserRefreshTokensUseCase(),
        private readonly rateLimiter = new RateLimiter(),
        private readonly events = eventBus,
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { id, password, sessionId, actor, ipAddress } = params

        if (!password || typeof password !== 'string') this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.PASSWORD_REQUIRED })

        const scope = params.scope ?? Scope.self(actor)

        if (params.requireCurrentPassword === true) await this.checkCurrentPassword({ ...params, scope })

        const user = await this.userRepository.patchById(id, { set: { password: await UserPassword.create(password) }, unset: {} }, scope)
        if (!user) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })

        await this.revokeUserRefreshTokens.execute({
            userId: id,
            now: new Date(),
            exceptFamilyId: actor?.userId === id ? sessionId : undefined,
        })

        await this.events.publish<AuthEventPayload>({ type: AuthEventType.PASSWORD_CHANGED, payload: { userId: id, email: user.email, ipAddress } })
    }

    private async checkCurrentPassword (params: Params & { scope: Scope }): Promise<void> {
        const { id, currentPassword, ipAddress, scope } = params

        if (!currentPassword || typeof currentPassword !== 'string') this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.CURRENT_PASSWORD_REQUIRED })

        const limited = params.rateLimit === true
        const accountKey = rateLimitKey(RateLimitScope.CHANGE_PASSWORD_ACCOUNT, id)

        if (limited) {
            const lockedFor = await this.rateLimiter.lockedFor(accountKey)
            if (lockedFor > 0) this.throwHttpError({ statusCode: HttpStatus.TOO_MANY_REQUESTS, errorMessage: ErrorMessage.TOO_MANY_ATTEMPTS, errorDetails: { retryAfterSeconds: lockedFor } })
        }

        const user = await this.userRepository.findByIdWithPassword(id, scope)
        if (!user) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })

        if (!await user.verifyPassword(currentPassword)) {
            const locked = limited && await this.rateLimiter.hit(accountKey, defaultRateLimitRules[RateLimitScope.CHANGE_PASSWORD_ACCOUNT]) > 0

            await this.events.publish<AuthEventPayload>({ type: AuthEventType.PASSWORD_CHANGE_FAILED, payload: { userId: id, email: user.email, locked, ipAddress } })

            this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.INVALID_CURRENT_PASSWORD })
        }

        if (limited) await this.rateLimiter.reset(accountKey)
    }
}
