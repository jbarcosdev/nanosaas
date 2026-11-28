import { ObjectId } from 'mongodb'
import { CurrentUser } from '@common/base/current-user'
import { OrgRole } from '@common/db'
import { EventBus, eventBus } from '@common/events'
import { billingPlatforms, createBillingPortal, getBillingAccount, listBillingAccounts, getEntitlement, handleBillingWebhook, listBillingTransactions, recordBillingTransaction, saveSubscription, setBillingProvider, startCheckout, BillingEventType, registerSubscriptionExtension } from '@modules/billing'
import { subscriptionExtensions } from '@modules/billing/helpers/billing-extensions'
import { plans, resolvePlan } from '@modules/plans'
import { Permission, defineRole, permissions, roles } from '@common/base'
import { fakeMongo } from '../support/fake-mongo-client'

jest.mock('@common/db', () => jest.requireActual('@common/db'))
jest.mock('@common/db/mongo-db.client', () => ({
    MongoClient: class {},
    getMongoDBClient: () => require('../support/fake-mongo-client').fakeMongo,
}))

const organizationId = new ObjectId().toHexString()
const otherOrganizationId = new ObjectId().toHexString()

const userIn = (orgId: string | undefined, role: OrgRole = OrgRole.OWNER, productRoles: string[] = []): CurrentUser => {
    const user = CurrentUser.fromJSON({ _id: new ObjectId(), email: 'a@mail.com' })

    return orgId ? user.setActiveOrganization(orgId, role, productRoles) : user
}

const DAY_MS = 24 * 60 * 60 * 1000
const owner = () => userIn(organizationId)

describe('billing', () => {
    beforeEach(() => {
        fakeMongo.reset()
        eventBus.clear()
        subscriptionExtensions.clear()
        setBillingProvider(undefined)
    })

    describe('billing accounts by organization and by resource', () => {
        const agent = (id: string) => ({ type: 'agent', id })

        it('keeps one account per organization and one per resource, so a PaaS can bill each resource apart', async () => {
            const organizationAccount = await getBillingAccount({ actor: owner() })
            const first = await getBillingAccount({ actor: owner(), resource: agent('a-1') })
            const second = await getBillingAccount({ actor: owner(), resource: agent('a-2') })
            const again = await getBillingAccount({ actor: owner(), resource: agent('a-1') })

            expect(new Set([organizationAccount.billingId, first.billingId, second.billingId]).size).toBe(3)
            expect(again.billingId).toBe(first.billingId)
            expect(first).toMatchObject({ resourceType: 'agent', resourceId: 'a-1', scopeKey: 'agent:a-1' })
            expect(organizationAccount.scopeKey).toBe('organization')
            expect((await listBillingAccounts({ actor: owner() })).map(account => account.scopeKey).sort()).toEqual(['agent:a-1', 'agent:a-2', 'organization'])
        })

        it('is premium only for the resource whose account has the subscription', async () => {
            const sub = (externalId: string) => ({ status: 'active', productId: 'pro_month', externalId, platform: 'polar', expiresAt: new Date(Date.now() + 30 * DAY_MS) }) as any

            await saveSubscription({ actor: owner(), resource: agent('a-1'), payload: sub('sub-a1') })

            expect((await getEntitlement({ actor: owner(), resource: agent('a-1') })).isPremium).toBe(true)
            expect((await getEntitlement({ actor: owner(), resource: agent('a-2') })).isPremium).toBe(false)
            expect((await getEntitlement({ actor: owner() })).isPremium).toBe(false)
            expect((await getEntitlement({ actor: userIn(otherOrganizationId), resource: agent('a-1') })).isPremium).toBe(false)
        })

        it('does not let a subscription be saved on the account of another organization', async () => {
            const foreign = await getBillingAccount({ actor: userIn(otherOrganizationId) })

            await expect(saveSubscription({ actor: owner(), payload: { billingId: foreign.billingId, externalId: 'sub-x', status: 'active' } as any })).rejects.toMatchObject({ statusCode: 404 })
        })

        it('does not create an account just to ask for its entitlement or to read it with create off', async () => {
            await getEntitlement({ actor: owner(), resource: agent('a-9') })

            expect(fakeMongo.collection('billing_accounts').docs).toHaveLength(0)
            await expect(getBillingAccount({ actor: owner(), resource: agent('a-9'), create: false })).rejects.toMatchObject({ statusCode: 404 })
        })

        it('resolves the plan of one resource apart from the others', async () => {
            plans.clear()
            plans.configure({ plans: [{ id: 'free', limits: {} }, { id: 'pro', productIds: ['pro_month'], limits: {} }], defaultPlanId: 'free' })
            await saveSubscription({ actor: owner(), resource: agent('a-1'), payload: { status: 'active', productId: 'pro_month', externalId: 'sub-a1', platform: 'polar' } as any })

            expect((await resolvePlan({ actor: owner(), resource: agent('a-1') })).plan.id).toBe('pro')
            expect((await resolvePlan({ actor: owner(), resource: agent('a-2') })).plan.id).toBe('free')
            plans.clear()
        })
    })

    describe('permissions', () => {
        beforeEach(() => {
            roles.clear()
            permissions.register('agents.read')
            defineRole({ key: 'accountant', permissions: [Permission.BILLING_READ, Permission.BILLING_MANAGE] })
            defineRole({ key: 'bookkeeper', permissions: [Permission.BILLING_READ] })
            defineRole({ key: 'developer', permissions: ['agents.read'] })
        })

        afterAll(() => roles.clear())

        const member = (...productRoles: string[]) => userIn(organizationId, OrgRole.MEMBER, productRoles)

        it('lets the accountant see and manage the billing without being an admin', async () => {
            const account = await getBillingAccount({ actor: member('accountant') })

            expect(account.billingId).toBeDefined()
            expect(await listBillingAccounts({ actor: member('accountant') })).toHaveLength(1)
            expect((await listBillingTransactions({ actor: member('accountant') })).items).toEqual([])
        })

        it('keeps the billing from the developer and from a plain member', async () => {
            for (const user of [member('developer'), member()]) {
                await expect(getBillingAccount({ actor: user })).rejects.toMatchObject({ statusCode: 403 })
                await expect(listBillingAccounts({ actor: user })).rejects.toMatchObject({ statusCode: 403 })
                await expect(listBillingTransactions({ actor: user })).rejects.toMatchObject({ statusCode: 403 })
            }
        })

        it('lets a role that only reads the billing look but not change it or pay', async () => {
            setBillingProvider({ platform: 'polar', createCheckout: jest.fn(), createPortalUrl: jest.fn(), cancelSubscription: jest.fn(), parseWebhook: jest.fn() } as any)
            await getBillingAccount({ actor: owner() })

            expect(await listBillingAccounts({ actor: member('bookkeeper') })).toHaveLength(1)
            await expect(startCheckout({ actor: member('bookkeeper'), payload: { productKey: 'pro', successUrl: 'x', returnUrl: 'y' } })).rejects.toMatchObject({ statusCode: 403 })
            await expect(createBillingPortal({ actor: member('bookkeeper') })).rejects.toMatchObject({ statusCode: 403 })
            await expect(saveSubscription({ actor: member('bookkeeper'), payload: { externalId: 's', status: 'active' } as any })).rejects.toMatchObject({ statusCode: 403 })
        })

        it('does not hide the plan from the members, who need it to know what they can use', async () => {
            await saveSubscription({ actor: owner(), payload: { status: 'active', productId: 'pro_month', externalId: 'sub-1', platform: 'polar', expiresAt: new Date(Date.now() + DAY_MS) } as any })

            expect((await getEntitlement({ actor: member() })).isPremium).toBe(true)
        })
    })

    describe('billing account', () => {
        it('creates one account per organization and answers the same afterwards', async () => {
            const first = await getBillingAccount({ actor: owner() })
            const second = await getBillingAccount({ actor: userIn(organizationId, OrgRole.ADMIN) })
            const other = await getBillingAccount({ actor: userIn(otherOrganizationId) })

            expect(first.billingId).toMatch(/^[0-9a-f-]{36}$/)
            expect(second.billingId).toBe(first.billingId)
            expect(other.billingId).not.toBe(first.billingId)
            expect(String(fakeMongo.collection('billing_accounts').docs[0].organizationId)).toBe(organizationId)
        })

        it('needs an organization and a manager role', async () => {
            await expect(getBillingAccount({ actor: userIn(undefined) })).rejects.toMatchObject({ statusCode: 400 })
            await expect(getBillingAccount({ actor: userIn(organizationId, OrgRole.MEMBER) })).rejects.toMatchObject({ statusCode: 403 })
        })
    })

    describe('ledger', () => {
        let billingId = ''

        beforeEach(async () => {
            billingId = (await getBillingAccount({ actor: owner() })).billingId!
        })

        const movement = (extra = {}) => ({ billingId, platform: 'apple', type: 'purchase', externalId: 'tx-1', amount: 9.99, currency: 'usd', occurredAt: new Date(), ...extra }) as any

        it('is idempotent by platform, external id and type', async () => {
            const first = await recordBillingTransaction({ payload: movement() })
            const again = await recordBillingTransaction({ payload: movement({ amount: 1 }) })

            expect(String(again._id)).toBe(String(first._id))
            expect(fakeMongo.collection('billing_transactions').docs).toHaveLength(1)
        })

        it('signs refunds and revocations as negative and converts to usd when it is given a converter', async () => {
            const refund = await recordBillingTransaction({ payload: movement({ type: 'refund', externalId: 'tx-2', amount: 5 }), toUsd: async amount => amount * 2 })

            expect(refund).toMatchObject({ amount: -5, amountUsd: -10, currency: 'USD' })
        })

        it('refuses a movement with missing fields or an unknown platform until the app registers it', async () => {
            await expect(recordBillingTransaction({ payload: movement({ externalId: undefined }) })).rejects.toMatchObject({ statusCode: 400 })
            await expect(recordBillingTransaction({ payload: movement({ platform: 'stripe', externalId: 'tx-3' }) })).rejects.toMatchObject({ statusCode: 400 })

            billingPlatforms.register('stripe')
            await expect(recordBillingTransaction({ payload: movement({ platform: 'stripe', externalId: 'tx-3' }) })).resolves.toMatchObject({ platform: 'stripe' })
        })

        it('belongs to the organization of the billing account, so only that organization lists it', async () => {
            await recordBillingTransaction({ payload: movement() })

            expect((await listBillingTransactions({ actor: owner() })).items).toHaveLength(1)
            expect((await listBillingTransactions({ actor: userIn(otherOrganizationId) })).items).toHaveLength(0)
        })

        it('refuses a movement of a billing account that does not exist', async () => {
            await expect(recordBillingTransaction({ payload: movement({ billingId: 'nope' }) })).rejects.toMatchObject({ statusCode: 404 })
        })
    })

    describe('subscriptions and entitlement', () => {
        const subscription = (extra = {}) => ({ status: 'active', productId: 'pro_month', externalId: 'sub-1', platform: 'polar', expiresAt: new Date(Date.now() + 30 * DAY_MS), ...extra }) as any

        it('creates the subscription for the organization and updates it by external id without moving it', async () => {
            await saveSubscription({ actor: owner(), payload: subscription() })
            await saveSubscription({ actor: owner(), payload: subscription({ status: 'past_due', ownerId: new ObjectId(), organizationId: otherOrganizationId }) })

            const [doc, ...rest] = fakeMongo.collection('subscriptions').docs
            expect(rest).toHaveLength(0)
            expect(doc.status).toBe('past_due')
            expect(String(doc.organizationId)).toBe(organizationId)
        })

        it('publishes the change so the app can react', async () => {
            const changed = jest.fn(async () => undefined)
            eventBus.subscribe(BillingEventType.SUBSCRIPTION_CHANGED, changed)

            await saveSubscription({ actor: owner(), payload: subscription() })

            expect(changed).toHaveBeenCalledWith(expect.objectContaining({ payload: expect.objectContaining({ created: true }) }))
        })

        it('is premium while the subscription is entitled and not expired', async () => {
            await saveSubscription({ actor: owner(), payload: subscription() })
            expect(await getEntitlement({ actor: owner() })).toMatchObject({ isPremium: true, productId: 'pro_month', source: 'polar' })
            expect(await getEntitlement({ actor: userIn(otherOrganizationId) })).toEqual({ isPremium: false })
        })

        it.each(['canceled', 'expired', 'unpaid'])('is not premium with a %s subscription, and past due still is', async status => {
            await saveSubscription({ actor: owner(), payload: subscription({ status }) })
            expect((await getEntitlement({ actor: owner() })).isPremium).toBe(false)

            await saveSubscription({ actor: owner(), payload: subscription({ status: 'past_due' }) })
            expect((await getEntitlement({ actor: owner() })).isPremium).toBe(true)
        })

        it('is not premium when the period already ended', async () => {
            await saveSubscription({ actor: owner(), payload: subscription({ expiresAt: new Date(Date.now() - DAY_MS) }) })

            expect((await getEntitlement({ actor: owner() })).isPremium).toBe(false)
        })

        it('keeps the data of a registered extension and does not let a client write a protected one', async () => {
            registerSubscriptionExtension({ key: 'seats', clientWritable: false, fromJSON: (value: number) => value, toJSON: (value: number) => value })

            await saveSubscription({ actor: owner(), payload: subscription({ seats: 5, properties: { a: 1 } }) })

            const [doc] = fakeMongo.collection('subscriptions').docs
            expect(doc.seats).toBeUndefined()
            expect(doc.properties).toBeUndefined()
        })
    })

    describe('provider', () => {
        const provider = () => ({
            platform: 'polar',
            createCheckout: jest.fn(async () => ({ id: 'c-1', url: 'https://pay/c-1' })),
            createPortalUrl: jest.fn(async () => 'https://portal'),
            cancelSubscription: jest.fn(),
            parseWebhook: jest.fn(),
        })

        it('starts the checkout for the organization, not for the user, and only for managers', async () => {
            const billing = provider()
            setBillingProvider(billing)

            const result = await startCheckout({ actor: owner(), payload: { productKey: 'pro', successUrl: 'https://a/ok', returnUrl: 'https://a', metadata: { x: '1' } } })

            expect(result.url).toBe('https://pay/c-1')
            expect(billing.createCheckout).toHaveBeenCalledWith(expect.objectContaining({ customerId: organizationId, productKey: 'pro', metadata: { x: '1', billingId: result.billingId } }))
            await expect(startCheckout({ actor: userIn(organizationId, OrgRole.MEMBER), payload: { productKey: 'pro', successUrl: 'x', returnUrl: 'y' } })).rejects.toMatchObject({ statusCode: 403 })
            await expect(startCheckout({ actor: userIn(undefined), payload: { productKey: 'pro', successUrl: 'x', returnUrl: 'y' } })).rejects.toMatchObject({ statusCode: 400 })
            expect(await createBillingPortal({ actor: owner() })).toEqual({ url: 'https://portal' })
        })

        it('updates a known subscription from a webhook, drops an out of order one and tells the app about the unknown ones', async () => {
            const billing = provider()
            setBillingProvider(billing)
            await saveSubscription({ actor: owner(), payload: { status: 'active', externalId: 'sub-1', platform: 'polar', lastNotificationAt: new Date('2026-11-10T00:00:00Z') } as any })

            const event = (extra = {}) => ({ id: 'sub-1', status: 'canceled', currentPeriodEnd: new Date('2026-12-01'), cancelAtPeriodEnd: true, modifiedAt: new Date('2026-11-20T00:00:00Z'), metadata: {}, ...extra })
            const changed = jest.fn(async () => undefined)
            eventBus.subscribe(BillingEventType.SUBSCRIPTION_CHANGED, changed)

            billing.parseWebhook.mockReturnValueOnce(event())
            expect((await handleBillingWebhook({ rawBody: '{}', headers: {} })).subscription).toMatchObject({ status: 'canceled', autoRenew: false })

            billing.parseWebhook.mockReturnValueOnce(event({ status: 'active', modifiedAt: new Date('2026-11-01T00:00:00Z') }))
            expect(await handleBillingWebhook({ rawBody: '{}', headers: {} })).toMatchObject({ stale: true })
            expect(fakeMongo.collection('subscriptions').docs[0].status).toBe('canceled')

            billing.parseWebhook.mockReturnValueOnce(event({ id: 'sub-unknown' }))
            const unknown = await handleBillingWebhook({ rawBody: '{}', headers: {} })
            expect(unknown.subscription).toBeUndefined()
            expect(changed).toHaveBeenCalledTimes(2)

            billing.parseWebhook.mockReturnValueOnce(null)
            expect(await handleBillingWebhook({ rawBody: '{}', headers: {} })).toEqual({ event: null })
        })

        it('creates the subscription of the account named in the checkout metadata, for the resource that was paid', async () => {
            const billing = provider()
            setBillingProvider(billing)
            const checkout = await startCheckout({ actor: owner(), payload: { productKey: 'pro', successUrl: 'https://a/ok', returnUrl: 'https://a', resource: { type: 'agent', id: 'a-1' } } })
            billing.parseWebhook.mockReturnValueOnce({ id: 'sub-new', productId: 'pro_month', status: 'active', currentPeriodEnd: new Date(Date.now() + 30 * DAY_MS), cancelAtPeriodEnd: false, modifiedAt: new Date(), metadata: { billingId: checkout.billingId } })

            const result = await handleBillingWebhook({ rawBody: '{}', headers: {} })

            expect(result.subscription).toMatchObject({ externalId: 'sub-new', platform: 'polar', productId: 'pro_month', billingId: checkout.billingId })
            expect(String(fakeMongo.collection('subscriptions').docs[0].organizationId)).toBe(organizationId)
            expect((await getEntitlement({ actor: owner(), resource: { type: 'agent', id: 'a-1' } })).isPremium).toBe(true)
        })

        it('fails clearly when no provider was configured', async () => {
            await expect(startCheckout({ actor: owner(), payload: { productKey: 'pro', successUrl: 'x', returnUrl: 'y' } })).rejects.toThrow('No billing provider')
        })
    })
})
