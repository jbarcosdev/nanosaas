import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { accountKeyOf, BillingResource } from '../entities'
import { BillingAccountRepository, SubscriptionRepository } from '../repositories'

export interface Params extends BaseUseCaseParams {
    billingId?: string
    resource?: BillingResource
}

export interface Output {
    isPremium: boolean
    billingId?: string
    source?: string
    productId?: string
    expiresAt?: Date | string
    autoRenew?: boolean
}

export class GetEntitlementUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly repository = new SubscriptionRepository(),
        private readonly accounts = new BillingAccountRepository(),
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const scope = params.scope ?? Scope.canView(params.actor)
        const account = params.billingId ? await this.accounts.findByBillingId(params.billingId, scope) : await this.accounts.findActive(scope, accountKeyOf(params.resource))
        if (!account?.billingId) return { isPremium: false }

        const active = await this.repository.findEntitled(scope, account.billingId)
        if (!active.length) return { isPremium: false, billingId: account.billingId }

        const time = (subscription: { expiresAt?: Date | string }) => subscription.expiresAt ? new Date(subscription.expiresAt).getTime() : Infinity
        const [current] = [...active].sort((a, b) => time(b) - time(a))

        return { isPremium: true, billingId: account.billingId, source: current.platform, productId: current.productId, expiresAt: current.expiresAt, autoRenew: current.autoRenew }
    }
}
