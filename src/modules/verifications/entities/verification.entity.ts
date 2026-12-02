import { BaseEntity, BaseEntityProps } from '@common/base/base.entity'

export enum VerificationFormat {
    CODE = 'code',
    LINK = 'link',
}

export interface VerificationProps extends BaseEntityProps {
    purpose?: string
    format?: string
    subject?: string
    secretHash?: string
    salt?: string
    expiresAt?: string | Date
    attempts?: number
    maxAttempts?: number
    usedAt?: string | Date | null
    invalidatedAt?: string | Date | null
    metadata?: Record<string, unknown>
}

export class Verification extends BaseEntity {
    constructor (
        props: VerificationProps,
        public purpose?: string,
        public format?: string,
        public subject?: string,
        public secretHash?: string,
        public salt?: string,
        public expiresAt?: Date,
        public attempts: number = 0,
        public maxAttempts: number = 0,
        public usedAt?: Date,
        public invalidatedAt?: Date,
        public metadata?: Record<string, unknown>,
    ) {
        super(props)
    }

    static fromJSON (json: VerificationProps): Verification {
        return new Verification(
            json,
            BaseEntity.toText(json.purpose),
            BaseEntity.toText(json.format),
            BaseEntity.toText(json.subject),
            BaseEntity.toText(json.secretHash),
            BaseEntity.toText(json.salt),
            BaseEntity.toDate(json.expiresAt),
            json.attempts ?? 0,
            json.maxAttempts ?? 0,
            BaseEntity.toDate(json.usedAt ?? undefined),
            BaseEntity.toDate(json.invalidatedAt ?? undefined),
            json.metadata && typeof json.metadata === 'object' ? { ...json.metadata } : undefined,
        )
    }

    toJSON (): VerificationProps {
        return {
            ...super.toJSON(),
            purpose: this.purpose,
            format: this.format,
            subject: this.subject,
            secretHash: this.secretHash,
            salt: this.salt,
            expiresAt: this.expiresAt,
            attempts: this.attempts,
            maxAttempts: this.maxAttempts,
            usedAt: this.usedAt,
            invalidatedAt: this.invalidatedAt,
            metadata: this.metadata,
        }
    }
}
