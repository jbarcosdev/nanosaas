import { IndexSpec, MongoRepository, Scope } from '@common/db'
import { getDatabaseName } from '@common/config'
import { Collection } from '@common/db/collection'
import { ApiKey, ApiKeyProps } from '../entities'

export interface ApiKeyFilter {
    ownerId?: string
    purpose?: string
    resourceId?: string
}

export class ApiKeyRepository {
    public readonly _ = new MongoRepository<ApiKeyProps>({
        database: getDatabaseName,
        collection: Collection.API_KEYS,
        scoped: true,
    })

    public async create (apiKey: ApiKey, scope: Scope): Promise<ApiKey> {
        const { _id, createdAt } = await this._.createOne({ payload: apiKey.toJSON(), scope })
        Object.assign(apiKey, { _id, createdAt })

        return apiKey
    }

    public async findByHash (keyHash: string, scope: Scope): Promise<ApiKeyProps | null> {
        return await this._.findOne({ scope, where: { keyHash } })
    }

    public async findActive (filter: ApiKeyFilter, scope: Scope): Promise<ApiKeyProps[]> {
        return await this._.findAll({ scope, where: this.activeWhere(filter), options: { sortBy: { _id: -1 } } })
    }

    public async findAll (filter: ApiKeyFilter, scope: Scope): Promise<ApiKeyProps[]> {
        return await this._.findAll({ scope, where: this.filterWhere(filter), options: { sortBy: { _id: -1 } } })
    }

    public async countUsable (filter: ApiKeyFilter & { resourceId?: string | null }, now: Date, scope: Scope): Promise<number> {
        const where = { ...this.activeWhere(filter), resourceId: filter.resourceId ?? null, $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }] }

        return await this._.count({ scope, where: where as any })
    }

    public async touch (id: string, now: Date, scope: Scope): Promise<void> {
        await this._.patchOne({ scope, where: { _id: this._.parseId(id) }, set: { lastUsedAt: now } })
    }

    public async revoke (id: string, now: Date, scope: Scope): Promise<ApiKeyProps | null> {
        const _id = this._.parseId(id)
        if (!_id) return null

        return await this._.patchOne({ scope, where: { _id, revokedAt: null } as any, set: { revokedAt: now } })
    }

    public async revokeMany (filter: ApiKeyFilter, now: Date, scope: Scope): Promise<number> {
        return await this._.updateMany({ scope, where: this.activeWhere(filter), payload: { revokedAt: now } })
    }

    private activeWhere (filter: ApiKeyFilter): any {
        return { revokedAt: null, ...this.filterWhere(filter) }
    }

    private filterWhere ({ ownerId, purpose, resourceId }: ApiKeyFilter): any {
        return {
            ...(ownerId ? { ownerId: this._.parseId(ownerId) } : {}),
            ...(purpose ? { purpose } : {}),
            ...(resourceId ? { resourceId } : {}),
        }
    }
}

export const API_KEY_INDEXES: IndexSpec[] = [{
    collection: Collection.API_KEYS,
    indexes: [
        { key: { keyHash: 1 }, unique: true },
        { key: { ownerId: 1, purpose: 1 } },
        { key: { purpose: 1, resourceId: 1 } },
    ],
}]
