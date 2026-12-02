import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { ErrorMessage, HttpStatus } from '@common/error'
import { Verification, VerificationFormat } from '../entities'
import { VerificationIssueLimit, verificationPurposes } from '../helpers/verification-purposes'
import { generateSalt, generateSecret, hashSecret, normalizeSubject } from '../helpers/verification-secrets'
import { VerificationRepository } from '../repositories'

const MILLISECONDS = 1000

export interface Params extends BaseUseCaseParams {
    purpose: string
    subject: string
    format?: VerificationFormat
    ttlSeconds?: number
    codeLength?: number
    maxAttempts?: number
    issueLimit?: VerificationIssueLimit
    metadata?: Record<string, unknown>
}

export interface Output {
    id: string
    purpose: string
    subject: string
    format: VerificationFormat
    secret: string
    expiresAt: Date
}

export class IssueVerificationUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly repository = new VerificationRepository(),
        private readonly now = () => new Date(),
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const definition = verificationPurposes.resolve(params.purpose)
        if (!definition) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.INVALID_VERIFICATION_PURPOSE, errorDetails: { value: params.purpose } })
        if (typeof params.subject !== 'string' || !params.subject.trim()) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.MISSING_FIELDS })

        const scope = params.scope ?? Scope.system('verifications are issued for a subject that is not always a user')
        const subject = normalizeSubject(params.subject)
        const format = params.format ?? definition!.format
        const ttlSeconds = params.ttlSeconds ?? definition!.ttlSeconds
        const codeLength = params.codeLength ?? definition!.codeLength
        const maxAttempts = format === VerificationFormat.CODE ? params.maxAttempts ?? definition!.maxAttempts : 0
        const limit = params.issueLimit ?? definition!.issueLimit
        const now = this.now()

        await this.assertWithinLimit(params.purpose, subject, limit, now, scope)
        await this.repository.invalidateActive(params.purpose, subject, now, scope)

        const secret = generateSecret(format, codeLength)
        const salt = generateSalt(format)
        const expiresAt = new Date(now.getTime() + ttlSeconds * MILLISECONDS)

        const verification = await this.repository.create(Verification.fromJSON({
            purpose: params.purpose,
            format,
            subject,
            secretHash: hashSecret(secret, salt),
            salt,
            expiresAt,
            attempts: 0,
            maxAttempts,
            metadata: params.metadata,
        }), scope)

        return { id: String(verification._id), purpose: params.purpose, subject, format, secret, expiresAt }
    }

    private async assertWithinLimit (purpose: string, subject: string, limit: VerificationIssueLimit, now: Date, scope: Scope): Promise<void> {
        const since = new Date(now.getTime() - limit.windowSeconds * MILLISECONDS)
        if (await this.repository.countIssuedSince(purpose, subject, since, scope) < limit.max) return

        const oldest = await this.repository.oldestIssuedSince(purpose, subject, since, scope)
        const retryAfterSeconds = oldest?.createdAt ? Math.max(1, Math.ceil((new Date(oldest.createdAt).getTime() + limit.windowSeconds * MILLISECONDS - now.getTime()) / MILLISECONDS)) : limit.windowSeconds

        this.throwHttpError({ statusCode: HttpStatus.TOO_MANY_REQUESTS, errorMessage: ErrorMessage.TOO_MANY_ATTEMPTS, errorDetails: { retryAfterSeconds } })
    }
}
