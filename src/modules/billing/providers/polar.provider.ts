import { ErrorMessage, HttpError, HttpStatus } from '@common/error'
import { RequestMethod } from '@common/helpers/http'
import { BillingPlatform, SubscriptionStatus } from '../entities'
import { BillingCheckoutParams, BillingProvider, BillingSubscriptionEvent } from './billing-provider'
import { verifyStandardWebhook } from './standard-webhooks'

const SUBSCRIPTION_EVENT_PREFIX = 'subscription.'
const DEFAULT_API_URL = 'https://api.polar.sh'
const DEFAULT_API_VERSION = '2026-10'
const DEFAULT_TOLERANCE_SECONDS = 300

export interface PolarOptions {
    accessToken?: string
    webhookSecret?: string
    apiUrl?: string
    apiVersion?: string
    webhookToleranceSeconds?: number
    products: Record<string, string | undefined>
}

interface PolarSubscriptionPayload {
    id: string
    product_id?: string
    status: SubscriptionStatus
    current_period_end: string
    cancel_at_period_end: boolean
    modified_at: string | null
    created_at: string
    metadata?: Record<string, unknown>
}

export class PolarBillingProvider implements BillingProvider {
    readonly platform = BillingPlatform.POLAR

    constructor (private readonly options: PolarOptions) {}

    private async request<T> (method: RequestMethod, path: string, body?: unknown, ignoredStatuses: number[] = []): Promise<T> {
        const { accessToken, apiUrl = DEFAULT_API_URL, apiVersion = DEFAULT_API_VERSION } = this.options
        if (!accessToken) throw new HttpError({ statusCode: HttpStatus.SERVICE_UNAVAILABLE, errorMessage: ErrorMessage.BILLING_UNAVAILABLE })

        const response = await fetch(`${apiUrl}${path}`, {
            method,
            headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json', 'Polar-Version': apiVersion },
            body: body === undefined ? undefined : JSON.stringify(body),
        })
        if (ignoredStatuses.includes(response.status)) return undefined as T

        if (!response.ok) throw new HttpError({ statusCode: HttpStatus.BAD_GATEWAY, errorMessage: ErrorMessage.BILLING_UNAVAILABLE, errorDetails: { status: response.status, path } })

        return (response.status === HttpStatus.NO_CONTENT ? undefined : await response.json()) as T
    }

    async createCheckout (params: BillingCheckoutParams): Promise<{ id: string, url: string }> {
        const product = this.options.products[params.productKey]
        if (!product) throw new HttpError({ statusCode: HttpStatus.SERVICE_UNAVAILABLE, errorMessage: ErrorMessage.BILLING_UNAVAILABLE })

        const checkout = await this.request<{ id: string, url: string }>(RequestMethod.POST, '/v1/checkouts/', {
            products: [product],
            external_customer_id: params.customerId,
            success_url: params.successUrl,
            return_url: params.returnUrl,
            metadata: params.metadata ?? {},
        })

        return { id: checkout.id, url: checkout.url }
    }

    async createPortalUrl (customerId: string): Promise<string> {
        const session = await this.request<{ customer_portal_url: string }>(RequestMethod.POST, '/v1/customer-sessions/', { external_customer_id: customerId })

        return session.customer_portal_url
    }

    async cancelSubscription (subscriptionId: string): Promise<void> {
        await this.request(RequestMethod.DELETE, `/v1/subscriptions/${encodeURIComponent(subscriptionId)}`, undefined, [HttpStatus.NOT_FOUND])
    }

    parseWebhook (rawBody: string, headers: Record<string, string | undefined>): BillingSubscriptionEvent | null {
        const { webhookSecret, webhookToleranceSeconds = DEFAULT_TOLERANCE_SECONDS } = this.options
        if (!webhookSecret || !verifyStandardWebhook(rawBody, headers, webhookSecret, webhookToleranceSeconds)) throw new HttpError({ statusCode: HttpStatus.FORBIDDEN, errorMessage: ErrorMessage.INVALID_SIGNATURE })

        let event: { type?: string, data?: PolarSubscriptionPayload }
        try {
            event = JSON.parse(rawBody)
        } catch {
            throw new HttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.INVALID_JSON })
        }

        const { type, data } = event
        if (!type?.startsWith(SUBSCRIPTION_EVENT_PREFIX) || !data?.id || !data.status) return null

        return {
            id: data.id,
            productId: data.product_id,
            status: data.status,
            currentPeriodEnd: new Date(data.current_period_end),
            cancelAtPeriodEnd: Boolean(data.cancel_at_period_end),
            modifiedAt: new Date(data.modified_at ?? data.created_at),
            metadata: data.metadata ?? {},
        }
    }
}
