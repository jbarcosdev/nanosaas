import { createHmac } from 'node:crypto'
import { verifyStandardWebhook, WebhookHeader } from '@modules/billing/providers/standard-webhooks'
import { PolarBillingProvider } from '@modules/billing/providers/polar.provider'
import { BillingPlatform, SubscriptionStatus } from '@modules/billing/entities'

const KEY = 'a-secret-of-the-provider'
const SECRET = `whsec_${Buffer.from(KEY).toString('base64')}`
const NOW = Date.parse('2026-11-28T12:00:00Z')
const SECONDS = Math.floor(NOW / 1000)

const sign = (body: string, id = 'msg-1', timestamp = String(SECONDS), key = Buffer.from(KEY)) => `v1,${createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest('base64')}`

const headers = (body: string, extra: Record<string, string | undefined> = {}) => ({ [WebhookHeader.ID]: 'msg-1', [WebhookHeader.TIMESTAMP]: String(SECONDS), [WebhookHeader.SIGNATURE]: sign(body), ...extra })

describe('webhook signature', () => {
    const body = JSON.stringify({ type: 'subscription.active' })

    it('accepts a valid signature, made with the decoded key of a whsec secret', () => {
        expect(verifyStandardWebhook(body, headers(body), SECRET, 300, NOW)).toBe(true)
    })

    it('accepts a secret that is used as it is, and one signature among several', () => {
        expect(verifyStandardWebhook(body, headers(body, { [WebhookHeader.SIGNATURE]: sign(body, 'msg-1', String(SECONDS), Buffer.from('plain-secret')) }), 'plain-secret', 300, NOW)).toBe(true)
        expect(verifyStandardWebhook(body, headers(body, { [WebhookHeader.SIGNATURE]: `v1,${Buffer.from('nope').toString('base64')} ${sign(body)} v2,abc` }), SECRET, 300, NOW)).toBe(true)
    })

    it('rejects a body that was changed, another secret, another message id and a signature that is not v1', () => {
        expect(verifyStandardWebhook(`${body} `, headers(body), SECRET, 300, NOW)).toBe(false)
        expect(verifyStandardWebhook(body, headers(body), `whsec_${Buffer.from('other').toString('base64')}`, 300, NOW)).toBe(false)
        expect(verifyStandardWebhook(body, headers(body, { [WebhookHeader.ID]: 'msg-2' }), SECRET, 300, NOW)).toBe(false)
        expect(verifyStandardWebhook(body, headers(body, { [WebhookHeader.SIGNATURE]: sign(body).replace('v1,', 'v2,') }), SECRET, 300, NOW)).toBe(false)
    })

    it('rejects a message that is too old or from the future, and a timestamp that is not a number', () => {
        const old = String(SECONDS - 301)
        const future = String(SECONDS + 301)

        expect(verifyStandardWebhook(body, headers(body, { [WebhookHeader.TIMESTAMP]: old, [WebhookHeader.SIGNATURE]: sign(body, 'msg-1', old) }), SECRET, 300, NOW)).toBe(false)
        expect(verifyStandardWebhook(body, headers(body, { [WebhookHeader.TIMESTAMP]: future, [WebhookHeader.SIGNATURE]: sign(body, 'msg-1', future) }), SECRET, 300, NOW)).toBe(false)
        expect(verifyStandardWebhook(body, headers(body, { [WebhookHeader.TIMESTAMP]: 'soon' }), SECRET, 300, NOW)).toBe(false)
    })

    it.each([WebhookHeader.ID, WebhookHeader.TIMESTAMP, WebhookHeader.SIGNATURE])('rejects a message without %s', header => {
        expect(verifyStandardWebhook(body, headers(body, { [header]: undefined }), SECRET, 300, NOW)).toBe(false)
    })
})

describe('Polar', () => {
    const provider = (extra = {}) => new PolarBillingProvider({ accessToken: 'token', webhookSecret: SECRET, products: { pro: 'prod-1' }, webhookToleranceSeconds: 10 * 365 * 24 * 3600, ...extra })

    const event = (type = 'subscription.updated', data: Record<string, unknown> = {}) => JSON.stringify({ type, data: { id: 'sub-1', product_id: 'prod-1', status: 'active', current_period_end: '2026-12-28T00:00:00Z', cancel_at_period_end: true, modified_at: '2026-11-27T00:00:00Z', created_at: '2026-11-01T00:00:00Z', metadata: { billingId: 'b-1' }, ...data } })

    const withSignature = (body: string) => { const timestamp = String(Math.floor(Date.now() / 1000)); return { [WebhookHeader.ID]: 'msg-1', [WebhookHeader.TIMESTAMP]: timestamp, [WebhookHeader.SIGNATURE]: sign(body, 'msg-1', timestamp) } }

    afterEach(() => jest.restoreAllMocks())

    it('is the polar platform', () => {
        expect(provider().platform).toBe(BillingPlatform.POLAR)
    })

    it('turns a subscription event into the neutral one', () => {
        const body = event()

        expect(provider().parseWebhook(body, withSignature(body))).toEqual({
            id: 'sub-1',
            productId: 'prod-1',
            status: SubscriptionStatus.ACTIVE,
            currentPeriodEnd: new Date('2026-12-28T00:00:00Z'),
            cancelAtPeriodEnd: true,
            modifiedAt: new Date('2026-11-27T00:00:00Z'),
            metadata: { billingId: 'b-1' },
        })
    })

    it('uses the creation date when the subscription was never modified, and ignores what is not a subscription', () => {
        const fresh = event('subscription.created', { modified_at: null })
        const order = event('order.created')

        expect(provider().parseWebhook(fresh, withSignature(fresh))?.modifiedAt).toEqual(new Date('2026-11-01T00:00:00Z'))
        expect(provider().parseWebhook(order, withSignature(order))).toBeNull()
    })

    it('answers 403 for a bad signature or without a secret, and 400 for a body that is not json', () => {
        const body = event()

        expect(() => provider().parseWebhook(body, { ...withSignature(body), [WebhookHeader.SIGNATURE]: 'v1,AAAA' })).toThrow(expect.objectContaining({ statusCode: 403 }))
        expect(() => provider({ webhookSecret: undefined }).parseWebhook(body, withSignature(body))).toThrow(expect.objectContaining({ statusCode: 403 }))
        expect(() => provider().parseWebhook('{no', withSignature('{no'))).toThrow(expect.objectContaining({ statusCode: 400 }))
    })

    describe('the api', () => {
        const respond = (status: number, body: unknown = {}) => jest.spyOn(global, 'fetch').mockResolvedValue({ ok: status >= 200 && status < 300, status, json: async () => body } as Response)

        it('creates a checkout for the customer, with the product of the key, the urls and the metadata', async () => {
            const fetch = respond(200, { id: 'co-1', url: 'https://pay/co-1' })

            const checkout = await provider().createCheckout({ productKey: 'pro', customerId: 'org-1', successUrl: 'https://a/ok', returnUrl: 'https://a', metadata: { billingId: 'b-1' } })

            expect(checkout).toEqual({ id: 'co-1', url: 'https://pay/co-1' })
            const [url, init] = fetch.mock.calls[0] as [string, RequestInit]
            expect(url).toBe('https://api.polar.sh/v1/checkouts/')
            expect(init.method).toBe('POST')
            expect((init.headers as Record<string, string>).Authorization).toBe('Bearer token')
            expect(JSON.parse(init.body as string)).toEqual({ products: ['prod-1'], external_customer_id: 'org-1', success_url: 'https://a/ok', return_url: 'https://a', metadata: { billingId: 'b-1' } })
        })

        it('answers 503 without a token or for a product that is not configured, and 502 when polar fails', async () => {
            respond(500)

            await expect(provider({ accessToken: undefined }).createCheckout({ productKey: 'pro', customerId: 'o', successUrl: 'a', returnUrl: 'b' })).rejects.toMatchObject({ statusCode: 503 })
            await expect(provider().createCheckout({ productKey: 'ghost', customerId: 'o', successUrl: 'a', returnUrl: 'b' })).rejects.toMatchObject({ statusCode: 503 })
            await expect(provider().createCheckout({ productKey: 'pro', customerId: 'o', successUrl: 'a', returnUrl: 'b' })).rejects.toMatchObject({ statusCode: 502 })
        })

        it('opens the portal of the customer and cancels a subscription, ignoring one that is already gone', async () => {
            respond(200, { customer_portal_url: 'https://portal/x' })
            expect(await provider().createPortalUrl('org-1')).toBe('https://portal/x')

            const fetch = respond(404)
            await expect(provider().cancelSubscription('sub 1')).resolves.toBeUndefined()
            expect((fetch.mock.calls.at(-1) as [string, RequestInit])[0]).toBe('https://api.polar.sh/v1/subscriptions/sub%201')

            respond(500)
            await expect(provider().cancelSubscription('sub-1')).rejects.toMatchObject({ statusCode: 502 })
        })
    })
})
