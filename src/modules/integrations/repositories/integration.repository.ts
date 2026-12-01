import { Patch } from '@common/base/utils'
import { IndexSpec, MongoRepository, QueryOptions, Scope } from '@common/db'
import { integrationExtensions } from '../helpers/integration-extensions'
import { CredentialStatus, DeletedReason, Integration, IntegrationProps } from '../entities'
import { Collection } from '@common/db/collection'

const VIEW_FIELDS = { _id: 1, ownerId: 1, service: 1, appId: 1, handle: 1, externalAccountId: 1, 'credentials.type': 1, 'credentials.status': 1, createdAt: 1 }

export class IntegrationRepository {
    public readonly _ = new MongoRepository<IntegrationProps>({
        collection: Collection.INTEGRATIONS,
        scoped: true,
        tenant: true,
        protectedFields: ['properties', ...integrationExtensions.protectedPaths()],
        encrypted: ['credentials.refreshToken', 'credentials.apiKey'],
    })

    public async create (integration: Integration, scope: Scope): Promise<Integration> {
        const { _id, ownerId, organizationId, createdAt, createdBy } = await this._.createOne({ payload: integration.toJSON(), scope })
        Object.assign(integration, { _id, ownerId, organizationId, createdAt, createdBy })

        return integration
    }

    public async findById (id: string, scope: Scope): Promise<IntegrationProps | null> {
        return await this._.findOne({ scope, where: { _id: this._.parseId(id) } })
    }

    public async findByHandle (handle: string, scope: Scope, service?: string, appId?: string): Promise<IntegrationProps | null> {
        return await this._.findOne({ scope, where: { handle, ...(service && { service, appId: appId ?? null }) } as any })
    }

    public async findViewById (id: string, scope: Scope): Promise<IntegrationProps | null> {
        return await this._.findOne({ scope, where: { _id: this._.parseId(id) }, select: VIEW_FIELDS as any })
    }

    public async findByExternalAccountId (service: string, externalAccountId: string, scope: Scope, appId?: string): Promise<IntegrationProps | null> {
        return await this._.findOne({ scope, where: { service, appId: appId ?? null, externalAccountId } as any })
    }

    public async findDeletedByHandle (handle: string, scope: Scope): Promise<IntegrationProps | null> {
        return await this._.findOne({ scope, where: { deletedHandle: handle }, options: { includeDeleted: true } })
    }

    public async findDeletedByExternalAccountId (service: string, externalAccountId: string, scope: Scope, appId?: string): Promise<IntegrationProps | null> {
        return await this._.findOne({ scope, where: { service, appId: appId ?? null, deletedExternalAccountId: externalAccountId } as any, options: { includeDeleted: true } })
    }

    public async findByProps (where: Record<string, unknown>, options: QueryOptions, scope: Scope): Promise<{ items: IntegrationProps[], hasMore: boolean }> {
        return await this._.findManyPaginated({ scope, where: where as Partial<IntegrationProps>, options, select: VIEW_FIELDS as any })
    }

    public async patchById (id: string, patch: Patch, scope: Scope): Promise<IntegrationProps | null> {
        return await this._.patchOne({ scope, where: { _id: this._.parseId(id) }, ...patch })
    }

    public async saveRefreshToken (id: string, refreshToken: string, scope: Scope): Promise<void> {
        await this.patchById(id, {
            set: {
                'credentials.refreshToken': refreshToken,
                'credentials.status': CredentialStatus.VALID,
                'credentials.lastRefreshedAt': new Date(),
            },
            unset: {},
        }, scope)
    }

    public async softDeleteById (id: string, integration: Pick<IntegrationProps, 'handle' | 'externalAccountId'>, scope: Scope, deletedReason = DeletedReason.USER_DISCONNECTED): Promise<IntegrationProps | null> {
        return await this._.softDeleteByPatch({
            scope,
            where: { _id: this._.parseId(id) },
            set: { deletedReason, deletedHandle: integration.handle, deletedExternalAccountId: integration.externalAccountId },
            unset: { handle: '', externalAccountId: '' },
        })
    }

    public async markCredentials (id: string, status: CredentialStatus, scope: Scope): Promise<void> {
        await this.patchById(id, { set: { 'credentials.status': status }, unset: {} }, scope)
    }

    public async countAll (scope: Scope): Promise<number> {
        return await this._.count({ scope, options: { includeDeleted: true } })
    }
}

export const INTEGRATION_INDEXES: IndexSpec[] = [{
    collection: Collection.INTEGRATIONS,
    indexes: [
        { key: { ownerId: 1, service: 1, appId: 1 } },
        { key: { organizationId: 1, service: 1 }, sparse: true },
        { key: { service: 1, appId: 1, externalAccountId: 1 }, unique: true, partialFilterExpression: { externalAccountId: { $type: 'string' } } },
        { key: { deletedHandle: 1 }, sparse: true },
    ],
}]
