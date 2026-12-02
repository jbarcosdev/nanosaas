import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { ErrorMessage, HttpStatus } from '@common/error'
import { VerificationProps } from '../entities'
import { verificationPurposes } from '../helpers/verification-purposes'
import { hashSecret, normalizeSubject, sameHash } from '../helpers/verification-secrets'
import { VerificationRepository } from '../repositories'

export interface Params extends BaseUseCaseParams {
    purpose: string
    secret: string
    subject?: string
}

export interface Output {
    id: string
    purpose: string
    subject: string
    metadata?: Record<string, unknown>
}

export class ConfirmVerificationUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly repository = new VerificationRepository(),
        private readonly now = () => new Date(),
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        if (!verificationPurposes.has(params.purpose)) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.INVALID_VERIFICATION_PURPOSE, errorDetails: { value: params.purpose } })
        if (typeof params.secret !== 'string' || !params.secret.trim()) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.MISSING_FIELDS })

        const scope = params.scope ?? Scope.system('verifications are confirmed by their secret, not by owner')
        const secret = params.secret.trim()
        const now = this.now()

        const found = params.subject === undefined
            ? await this.findByLink(params.purpose, secret, scope)
            : await this.matchCode(params.purpose, normalizeSubject(params.subject), secret, now, scope)

        if (new Date(found.expiresAt as Date) <= now) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.VERIFICATION_EXPIRED })

        const claimed = await this.repository.claim(String(found._id), now, scope)
        if (!claimed) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.INVALID_TOKEN })

        return { id: String(found._id), purpose: params.purpose, subject: String(found.subject), metadata: found.metadata }
    }

    private async findByLink (purpose: string, secret: string, scope: Scope): Promise<VerificationProps> {
        const found = await this.repository.findBySecretHash(purpose, hashSecret(secret), scope)
        if (!found || found.usedAt || found.invalidatedAt) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.INVALID_TOKEN })

        return found!
    }

    private async matchCode (purpose: string, subject: string, secret: string, now: Date, scope: Scope): Promise<VerificationProps> {
        const active = await this.repository.findActive(purpose, subject, scope)
        if (!active) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.INVALID_TOKEN })

        const id = String(active!._id)
        const attempt = await this.repository.countAttempt(id, active!.maxAttempts ?? 0, scope)
        if (!attempt) {
            await this.repository.invalidate(id, now, scope)
            this.throwHttpError({ statusCode: HttpStatus.TOO_MANY_REQUESTS, errorMessage: ErrorMessage.TOO_MANY_ATTEMPTS })
        }

        if (!sameHash(hashSecret(secret, attempt!.salt), String(attempt!.secretHash))) {
            const attemptsLeft = Math.max(0, (attempt!.maxAttempts ?? 0) - (attempt!.attempts ?? 0))
            if (attemptsLeft === 0) await this.repository.invalidate(id, now, scope)

            this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.INVALID_TOKEN, errorDetails: { attemptsLeft } })
        }

        return attempt!
    }
}
