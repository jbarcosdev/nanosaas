import { SubscriptionStatus } from '../entities'

export interface BillingSubscriptionEvent {
    id: string
    productId?: string
    status: SubscriptionStatus
    currentPeriodEnd: Date
    cancelAtPeriodEnd: boolean
    modifiedAt: Date
    metadata: Record<string, unknown>
}

export interface BillingCheckoutParams {
    productKey: string
    customerId: string
    successUrl: string
    returnUrl: string
    metadata?: Record<string, string>
}

export interface BillingProvider {
    readonly platform: string
    createCheckout (params: BillingCheckoutParams): Promise<{ id: string, url: string }>
    createPortalUrl (customerId: string): Promise<string>
    cancelSubscription (subscriptionId: string): Promise<void>
    parseWebhook (rawBody: string, headers: Record<string, string | undefined>): BillingSubscriptionEvent | null
}

let billingProvider: BillingProvider | undefined

export function setBillingProvider (provider?: BillingProvider): void {
    billingProvider = provider
}

export function getBillingProvider (): BillingProvider {
    if (!billingProvider) throw new Error('[Billing] No billing provider configured, call setBillingProvider first')

    return billingProvider
}
