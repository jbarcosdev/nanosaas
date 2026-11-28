import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { eventBus } from '@common/events'
import { EmailTemplate, getEmailProvider } from '@common/providers'
import { defaultRateLimitRules, RateLimiter, RateLimitScope, rateLimitKey } from '@common/rate-limit'
import { AuthEventPayload, AuthEventType } from '../helpers/auth-events'
import { IssuePasswordResetTokenUseCase } from './issue-password-reset-token.use-case'
import { ErrorMessage, HttpStatus } from '@common/error'

export interface Params extends BaseUseCaseParams {
    payload?: { email?: string }
    ipAddress?: string
    resetUrl?: (token: string, language?: string) => string
}

export type Output = void

export class RecoverPasswordUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly issueToken = new IssuePasswordResetTokenUseCase(),
        private readonly rateLimiter = new RateLimiter(),
        private readonly events = eventBus,
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { payload, ipAddress, resetUrl } = params
        const email = payload?.email

        if (typeof email !== 'string' || !email) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.MISSING_FIELDS })
        if (!resetUrl) throw new Error('[Recover Password] resetUrl is required')

        const accountKey = rateLimitKey(RateLimitScope.RECOVER_ACCOUNT, email)
        const ipKey = ipAddress ? rateLimitKey(RateLimitScope.RECOVER_IP, ipAddress) : undefined
        const lockedFor = Math.max(await this.rateLimiter.lockedFor(accountKey), ipKey ? await this.rateLimiter.lockedFor(ipKey) : 0)

        if (lockedFor > 0) this.throwHttpError({ statusCode: HttpStatus.TOO_MANY_REQUESTS, errorMessage: ErrorMessage.TOO_MANY_ATTEMPTS, errorDetails: { retryAfterSeconds: lockedFor } })

        await this.rateLimiter.hit(accountKey, defaultRateLimitRules[RateLimitScope.RECOVER_ACCOUNT])
        if (ipKey) await this.rateLimiter.hit(ipKey, defaultRateLimitRules[RateLimitScope.RECOVER_IP])

        const issued = await this.issueToken.execute({ payload: { email } })

        if (!issued) {
            await this.events.publish<AuthEventPayload>({ type: AuthEventType.PASSWORD_RECOVERY_FAILED, payload: { email, ipAddress } })
            return
        }

        const language = issued.user.preferences?.language?.isoCode

        await getEmailProvider().send({
            to: issued.user.email!,
            template: EmailTemplate.PASSWORD_RESET,
            language,
            data: { url: resetUrl(issued.token, language), firstName: issued.user.firstName },
        })

        await this.events.publish<AuthEventPayload>({ type: AuthEventType.PASSWORD_RECOVERY_REQUESTED, payload: { userId: String(issued.user._id), ipAddress } })
    }
}
