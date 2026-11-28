import { Permission } from '@common/base/permission'
import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { flattenObject } from '@common/base/utils'
import { Scope } from '@common/db'
import { ErrorMessage, HttpStatus } from '@common/error'
import { eventBus } from '@common/events'
import { BillingEventType, BillingResource, Subscription, SubscriptionProps } from '../entities'
import { BillingAccountRepository, SubscriptionRepository } from '../repositories'
import { GetBillingAccountUseCase } from './get-billing-account.use-case'

export interface Params extends BaseUseCaseParams {
    payload?: SubscriptionProps
    resource?: BillingResource
}

export type Output = SubscriptionProps

export class SaveSubscriptionUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly repository = new SubscriptionRepository(),
        private readonly accounts = new BillingAccountRepository(),
        private readonly getAccount = new GetBillingAccountUseCase(accounts),
        private readonly events = eventBus,
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { payload, actor, resource } = params
        if (!payload) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.MISSING_FIELDS })

        const scope = params.scope ?? Scope.allow(actor, Permission.BILLING_MANAGE)
        const account = payload.billingId
            ? await this.accounts.findByBillingId(payload.billingId, scope)
            : await this.getAccount.execute({ actor, resource, scope: params.scope })
        if (!account?.billingId) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.BILLING_ACCOUNT_NOT_FOUND })

        const belongs = { billingId: account.billingId, ownerId: account.ownerId, organizationId: account.organizationId }
        const existing = await this.repository.findByExternalId(payload.externalId, scope)

        let saved: SubscriptionProps
        if (existing) {
            const { _id, ...changes } = Subscription.fromJSON({ ...payload, ...belongs }).toJSON()
            const set = Object.fromEntries(Object.entries(flattenObject(changes)).filter(([key, value]) => value !== undefined && !['ownerId', 'organizationId', 'billingId'].includes(key)))
            saved = (await this.repository.patchById(String(existing._id), { set, unset: {} }, scope))!
        } else {
            saved = (await this.repository.create(Subscription.fromJSON({ ...payload, ...belongs }), scope)).toJSON()
        }

        await this.events.publish({ type: BillingEventType.SUBSCRIPTION_CHANGED, payload: { subscription: saved, created: !existing } })

        return saved
    }
}
