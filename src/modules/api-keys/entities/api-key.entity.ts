import { BaseEntity, BaseEntityProps } from '@common/base/base.entity'

export interface ApiKeyProps extends BaseEntityProps {
    name?: string
    purpose?: string
    resourceId?: string | null
    keyHash?: string
    hint?: string
    expiresAt?: string | Date | null
    lastUsedAt?: string | Date | null
    revokedAt?: string | Date | null
}

export interface ApiKeyView {
    id: string
    name: string
    purpose: string
    resourceId?: string
    organizationId?: string
    hint: string
    createdAt: Date
    expiresAt?: Date
    lastUsedAt?: Date
}

export class ApiKey extends BaseEntity {
    constructor (
        props: ApiKeyProps,
        public name?: string,
        public purpose?: string,
        public resourceId?: string,
        public keyHash?: string,
        public hint?: string,
        public expiresAt?: Date,
        public lastUsedAt?: Date,
        public revokedAt?: Date,
    ) {
        super(props)
    }

    static fromJSON (json: ApiKeyProps): ApiKey {
        return new ApiKey(
            json,
            BaseEntity.toText(json.name),
            BaseEntity.toText(json.purpose),
            BaseEntity.toText(json.resourceId ?? undefined),
            BaseEntity.toText(json.keyHash),
            json.hint,
            BaseEntity.toDate(json.expiresAt ?? undefined),
            BaseEntity.toDate(json.lastUsedAt ?? undefined),
            BaseEntity.toDate(json.revokedAt ?? undefined),
        )
    }

    isExpired (now: Date): boolean {
        return !!this.expiresAt && this.expiresAt <= now
    }

    toJSON (): ApiKeyProps {
        return {
            ...super.toJSON(),
            name: this.name,
            purpose: this.purpose,
            resourceId: this.resourceId,
            keyHash: this.keyHash,
            hint: this.hint,
            expiresAt: this.expiresAt,
            lastUsedAt: this.lastUsedAt,
            revokedAt: this.revokedAt,
        }
    }

    toView (): ApiKeyView {
        return {
            id: String(this._id),
            name: this.name!,
            purpose: this.purpose!,
            resourceId: this.resourceId,
            organizationId: this.organizationId ? String(this.organizationId) : undefined,
            hint: this.hint!,
            createdAt: this.createdAt!,
            expiresAt: this.expiresAt,
            lastUsedAt: this.lastUsedAt,
        }
    }
}
