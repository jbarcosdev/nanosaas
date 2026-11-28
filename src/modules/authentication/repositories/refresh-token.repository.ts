import { IndexSpec, MongoRepository, Scope } from '@common/db'
import { getDatabaseName } from '@common/config'
import { RefreshToken, RefreshTokenProps } from '../entities'
import { Collection } from '@common/db/collection'

export class RefreshTokenRepository {
    public readonly _ = new MongoRepository<RefreshTokenProps>({
        database: getDatabaseName,
        collection: Collection.REFRESH_TOKENS,
        scoped: true,
        ownerField: 'userId',
    })

    public async create (token: RefreshToken, scope: Scope): Promise<RefreshToken> {
        const { _id, createdAt } = await this._.createOne({ payload: token.toJSON(), scope })
        Object.assign(token, { _id, createdAt })
        return token
    }

    public async findByHash (tokenHash: string, scope: Scope): Promise<RefreshTokenProps | null> {
        return await this._.findOne({ scope, where: { tokenHash } })
    }

    public async claim (tokenHash: string, now: Date, scope: Scope): Promise<RefreshTokenProps | null> {
        return await this._.claimOne({ scope, where: { tokenHash, usedAt: null, revokedAt: null } as any, set: { usedAt: now } })
    }

    public async revokeFamily (familyId: string, now: Date, scope: Scope): Promise<number> {
        return await this._.updateMany({ scope, where: { familyId, revokedAt: null } as any, payload: { revokedAt: now } })
    }

    public async revokeUser (userId: string, now: Date, scope: Scope, exceptFamilyId?: string): Promise<number> {
        const id = this._.parseId(userId)
        if (!id) return 0

        return await this._.updateMany({
            scope,
            where: { userId: id, revokedAt: null, ...(exceptFamilyId ? { familyId: { $ne: exceptFamilyId } } : {}) } as any,
            payload: { revokedAt: now },
        })
    }
}

export const AUTH_INDEXES: IndexSpec[] = [
    {
        collection: Collection.REFRESH_TOKENS,
        indexes: [
            { key: { tokenHash: 1 }, unique: true },
            { key: { familyId: 1 } },
            { key: { userId: 1 } },
            { key: { expiresAt: 1 }, expireAfterSeconds: 24 * 60 * 60 },
        ],
    },
    {
        collection: Collection.REVOKED_TOKENS,
        indexes: [
            { key: { jti: 1 }, unique: true },
            { key: { expiresAt: 1 }, expireAfterSeconds: 0 },
        ],
    },
]
