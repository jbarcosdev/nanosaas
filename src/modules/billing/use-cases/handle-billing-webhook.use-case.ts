import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { eventBus } from '@common/events'
import { BillingEventType, SubscriptionProps } from '../entities'
import { BillingSubscriptionEvent, getBillingProvider } from '../providers'
import { SubscriptionRepository } from '../repositories'
import { SaveSubscriptionUseCase } from './save-subscription.use-case'
import { ErrorMessage, HttpStatus } from '@common/error'

export interface Params extends BaseUseCaseParams {
    rawBody: string
    headers: Record<string, string | undefined>
}

export interface Output {
    event: BillingSubscriptionEvent | null
    subscription?: SubscriptionProps
    stale?: boolean
}

export class HandleBillingWebhookUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly repository = new SubscriptionRepository(),
        private readonly events = eventBus,
        private readonly save = new SaveSubscriptionUseCase(),
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const provider = getBillingProvider()
        const event = provider.parseWebhook(params.rawBody, params.headers)
        if (!event) return { event: null }

        const scope = Scope.system('billing: provider webhook, there is no user')
        const existing = await this.repository.findByExternalId(event.id, scope)

        if (existing?.lastNotificationAt && event.modifiedAt < new Date(existing.lastNotificationAt)) return { event, subscription: existing, stale: true }

        const billingId = typeof event.metadata.billingId === 'string' ? event.metadata.billingId : undefined
        if (!existing && billingId) {
            const created = await this.save.execute({ scope, payload: { billingId, externalId: event.id, platform: provider.platform, productId: event.productId, status: event.status, expiresAt: event.currentPeriodEnd, autoRenew: !event.cancelAtPeriodEnd, lastNotificationAt: event.modifiedAt } })

            return { event, subscription: created }
        }

        const subscription = existing
            ? (await this.repository.patchById(String(existing._id), { set: { status: event.status, expiresAt: event.currentPeriodEnd, autoRenew: !event.cancelAtPeriodEnd, lastNotificationAt: event.modifiedAt }, unset: {} }, scope)) ?? undefined
            : undefined

        const { requiredErrors } = await this.events.publish({ type: BillingEventType.SUBSCRIPTION_CHANGED, payload: { event, subscription, created: false } })
        if (requiredErrors.length) this.throwHttpError({ statusCode: HttpStatus.INTERNAL_SERVER_ERROR, errorMessage: ErrorMessage.BILLING_EVENT_FAILED })

        return { event, subscription }
    }
}
