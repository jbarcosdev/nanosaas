import { Patch } from '@common/base/utils'
import { IndexSpec, MongoRepository, QueryOptions, Scope } from '@common/db'
import { billingAccountExtensions, subscriptionExtensions } from '../helpers/billing-extensions'
import { BillingAccount, BillingAccountProps, BillingAccountStatus, BillingTransaction, BillingTransactionProps, ENTITLED_STATUSES, Subscription, SubscriptionProps } from '../entities'
import { Collection } from '@common/db/collection'

export class BillingAccountRepository {
    public readonly _ = new MongoRepository<BillingAccountProps>({ collection: Collection.BILLING_ACCOUNTS, scoped: true, tenant: true, protectedFields: ['properties', ...billingAccountExtensions.protectedPaths()] })

    public async create (account: BillingAccount, scope: Scope): Promise<BillingAccount> {
        const { _id, ownerId, organizationId, createdAt, createdBy } = await this._.createOne({ payload: account.toJSON(), scope })
        Object.assign(account, { _id, ownerId, organizationId, createdAt, createdBy })

        return account
    }

    public async findActive (scope: Scope, scopeKey: string): Promise<BillingAccountProps | null> {
        return await this._.findOne({ scope, where: { status: BillingAccountStatus.ACTIVE, scopeKey } })
    }

    public async listActive (scope: Scope): Promise<BillingAccountProps[]> {
        return await this._.findAll({ scope, where: { status: BillingAccountStatus.ACTIVE } })
    }

    public async findByBillingId (billingId: string, scope: Scope): Promise<BillingAccountProps | null> {
        return await this._.findOne({ scope, where: { billingId } })
    }
}

export class BillingTransactionRepository {
    public readonly _ = new MongoRepository<BillingTransactionProps>({ collection: Collection.BILLING_TRANSACTIONS, scoped: true, tenant: true })

    public async create (transaction: BillingTransaction, scope: Scope): Promise<BillingTransaction> {
        const { _id, createdAt } = await this._.createOne({ payload: transaction.toJSON(), scope })
        Object.assign(transaction, { _id, createdAt })

        return transaction
    }

    public async findByKey (platform: string, externalId: string, type: string, scope: Scope): Promise<BillingTransactionProps | null> {
        return await this._.findOne({ scope, where: { platform, externalId, type } as Partial<BillingTransactionProps> })
    }

    public async findByProps (where: Partial<BillingTransactionProps>, options: QueryOptions, scope: Scope): Promise<{ items: BillingTransactionProps[], hasMore: boolean }> {
        return await this._.findManyPaginated({ scope, where, options, select: { source: 0, __v: 0 } })
    }
}

export class SubscriptionRepository {
    public readonly _ = new MongoRepository<SubscriptionProps>({ collection: Collection.SUBSCRIPTIONS, scoped: true, tenant: true, protectedFields: ['properties', ...subscriptionExtensions.protectedPaths()] })

    public async create (subscription: Subscription, scope: Scope): Promise<Subscription> {
        const { _id, ownerId, organizationId, createdAt, createdBy } = await this._.createOne({ payload: subscription.toJSON(), scope })
        Object.assign(subscription, { _id, ownerId, organizationId, createdAt, createdBy })

        return subscription
    }

    public async findByProps (where: Partial<SubscriptionProps>, options: QueryOptions, scope: Scope): Promise<{ items: SubscriptionProps[], hasMore: boolean }> {
        return await this._.findManyPaginated({ scope, where, options })
    }

    public async findEntitled (scope: Scope, billingId: string): Promise<SubscriptionProps[]> {
        return await this._.findAll({ scope, where: { billingId, status: { $in: ENTITLED_STATUSES }, $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] } as any })
    }

    public async findById (id: string, scope: Scope): Promise<SubscriptionProps | null> {
        return await this._.findOne({ scope, where: { _id: this._.parseId(id) } })
    }

    public async findByExternalId (externalId: string | undefined, scope: Scope): Promise<SubscriptionProps | null> {
        if (!externalId) return null

        return await this._.findOne({ scope, where: { externalId } })
    }

    public async patchById (id: string, patch: Patch, scope: Scope): Promise<SubscriptionProps | null> {
        return await this._.patchOne({ scope, where: { _id: this._.parseId(id) }, ...patch })
    }
}

export const BILLING_INDEXES: IndexSpec[] = [
    { collection: Collection.BILLING_ACCOUNTS, indexes: [{ key: { billingId: 1 }, unique: true }, { key: { organizationId: 1, scopeKey: 1 }, unique: true, partialFilterExpression: { status: BillingAccountStatus.ACTIVE } }] },
    { collection: Collection.BILLING_TRANSACTIONS, indexes: [{ key: { platform: 1, externalId: 1, type: 1 }, unique: true }, { key: { billingId: 1, occurredAt: -1 } }] },
    { collection: Collection.SUBSCRIPTIONS, indexes: [{ key: { ownerId: 1, status: 1 } }, { key: { billingId: 1, status: 1 } }, { key: { organizationId: 1, status: 1 } }, { key: { externalId: 1 }, sparse: true }] },
]
