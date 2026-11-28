import { ObjectId } from 'mongodb'
import { Actor } from '@common/base/actor'
import { Permission, defineRole, permissions, roles } from '@common/base'
import { OrgRole, ensureIndexes, Scope } from '@common/db'
import { eventBus } from '@common/events'
import { MongoRateLimitStore, RATE_LIMITS_INDEXES, RateLimiter, defaultRateLimitRules, RateLimitScope } from '@common/rate-limit'
import { MongoOAuthStateStore, OAUTH_STATES_INDEXES } from '@modules/oauth'
import { OAuthState } from '@modules/oauth/entities'
import { listActivities, trackActivity, trackActivityStrict, activityTypes, subscribeActivityTracking } from '@modules/activities'
import { checkLimit, assertLimit, plans } from '@modules/plans'
import { getUserById, ListUsersByProps, deleteUser, updateUser, USER_INDEXES } from '@modules/users'
import { ORGANIZATION_INDEXES } from '@modules/organizations'
import { BILLING_INDEXES } from '@modules/billing'
import { INTEGRATION_INDEXES } from '@modules/integrations'
import { ACTIVITY_INDEXES } from '@modules/activities'
import { AUTH_INDEXES } from '@modules/authentication'
import { fakeMongo } from '../support/fake-mongo-client'

jest.mock('@common/db', () => jest.requireActual('@common/db'))
jest.mock('@common/db/mongo-db.client', () => ({
    MongoClient: class {},
    getMongoDBClient: () => require('../support/fake-mongo-client').fakeMongo,
}))

const idOf = () => new ObjectId().toHexString()

describe('the rate limit store in Mongo', () => {
    beforeEach(() => fakeMongo.reset())

    it('saves, reads and replaces the record of a key, with a time to live', async () => {
        const store = new MongoRateLimitStore()
        expect(await store.find('k')).toBeUndefined()

        await store.save('k', { count: 1, windowStart: 10, lockedUntil: 0 }, 60)
        await store.save('k', { count: 2, windowStart: 10, lockedUntil: 5 }, 60)

        expect(await store.find('k')).toEqual({ count: 2, windowStart: 10, lockedUntil: 5 })
        expect(fakeMongo.collection('rate_limits').docs).toHaveLength(1)
        expect(fakeMongo.collection('rate_limits').docs[0].expiresAt.getTime()).toBeGreaterThan(Date.now())
    })

    it('registers a key only the first time, so an alert is sent once', async () => {
        const store = new MongoRateLimitStore()

        expect(await store.saveIfAbsent('alert', 60)).toBe(true)
        expect(await store.saveIfAbsent('alert', 60)).toBe(false)
    })

    it('works with the limiter on top of it, locking and unlocking', async () => {
        let now = 1_000_000
        const limiter = new RateLimiter(new MongoRateLimitStore(), () => now)
        const rule = defaultRateLimitRules[RateLimitScope.LOGIN_ACCOUNT]

        for (let attempt = 0; attempt < rule.max - 1; attempt++) expect(await limiter.hit('login', rule)).toBe(0)
        expect(await limiter.hit('login', rule)).toBe(rule.lockSeconds)
        expect(await limiter.lockedFor('login')).toBe(rule.lockSeconds)

        now += (rule.lockSeconds + 1) * 1000
        expect(await limiter.lockedFor('login')).toBe(0)
    })
})

describe('the state store of OAuth in Mongo', () => {
    beforeEach(() => fakeMongo.reset())

    const state: OAuthState = { provider: 'google', purpose: 'integration', service: 'gmail', userId: 'u1', organizationId: 'o1', redirectUri: 'x', codeVerifier: 'v', expiresAt: 123 }

    it('gives a state back only once', async () => {
        const store = new MongoOAuthStateStore()
        await store.save('oauth_1', state, 600)

        expect(await store.take('oauth_1')).toEqual(state)
        expect(await store.take('oauth_1')).toBeUndefined()
        expect(await store.take('oauth_other')).toBeUndefined()
    })

    it('keeps it with a time to live longer than the one of the flow', async () => {
        await new MongoOAuthStateStore().save('oauth_1', state, 600)

        expect(fakeMongo.collection('oauth_states').docs[0].ttlAt.getTime()).toBeGreaterThan(Date.now() + 600 * 1000)
    })
})

describe('the indexes', () => {
    it('are applied one collection at a time, skipping the ones without indexes', async () => {
        const createIndexes = jest.fn(async () => [])
        const db = { collection: jest.fn(() => ({ createIndexes })) } as any

        await ensureIndexes(db, [{ collection: 'a', indexes: [{ key: { x: 1 } }] }, { collection: 'b', indexes: [] }, { collection: 'c', indexes: [{ key: { y: 1 }, unique: true }] }])

        expect(db.collection.mock.calls.map((call: string[]) => call[0])).toEqual(['a', 'c'])
        expect(createIndexes).toHaveBeenNthCalledWith(2, [{ key: { y: 1 }, unique: true }])
    })

    it('are all valid specs that the app can hand to ensureIndexes', () => {
        const specs = [...USER_INDEXES, ...AUTH_INDEXES, ...ORGANIZATION_INDEXES, ...BILLING_INDEXES, ...INTEGRATION_INDEXES, ...ACTIVITY_INDEXES, ...RATE_LIMITS_INDEXES, ...OAUTH_STATES_INDEXES]
        const names = specs.map(spec => spec.collection)

        expect(names.every(name => typeof name === 'string' && name.length > 0)).toBe(true)
        expect(specs.every(spec => spec.indexes.length > 0 && spec.indexes.every(index => Object.keys(index.key).length > 0))).toBe(true)
        expect(new Set(names)).toEqual(new Set(['users', 'refresh_tokens', 'revoked_tokens', 'organizations', 'memberships', 'invitations', 'billing_accounts', 'billing_transactions', 'subscriptions', 'integrations', 'activities', 'rate_limits', 'oauth_states']))
    })
})

describe('activities', () => {
    const organizationId = idOf()
    const member = (...productRoles: string[]) => Actor.fromClaims({ userId: idOf() }).withOrganization(organizationId, OrgRole.MEMBER, productRoles)
    const owner = () => Actor.fromClaims({ userId: idOf() }).withOrganization(organizationId, OrgRole.OWNER)

    beforeEach(() => {
        fakeMongo.reset()
        eventBus.clear()
        roles.clear()
    })

    afterAll(() => roles.clear())

    it('are listed newest first with the filter by type and the page, for who has the permission', async () => {
        for (const type of ['page_view', 'user_login', 'page_view']) await trackActivityStrict({ actor: owner(), payload: { type } })

        const all = await listActivities({ actor: owner() })
        const views = await listActivities({ actor: owner(), type: 'page_view' })
        const firstPage = await listActivities({ actor: owner(), options: { page: 1, limit: 2 } })

        expect(all.items).toHaveLength(3)
        expect(views.items.every(item => item.type === 'page_view')).toBe(true)
        expect(views.items).toHaveLength(2)
        expect(firstPage).toMatchObject({ hasMore: true })
        expect(firstPage.items).toHaveLength(2)
    })

    it('are not listed for a plain member, and are for a role that has the permission', async () => {
        permissions.register('audit')
        defineRole({ key: 'auditor', permissions: [Permission.ACTIVITIES_READ] })
        await trackActivityStrict({ actor: owner(), payload: { type: 'page_view' } })

        await expect(listActivities({ actor: member() })).rejects.toMatchObject({ statusCode: 403 })
        expect((await listActivities({ actor: member('auditor') })).items).toHaveLength(1)
        expect((await listActivities({ actor: Actor.fromClaims({ userId: idOf() }).withOrganization(idOf(), OrgRole.OWNER) })).items).toHaveLength(0)
    })

    it('are tracked without breaking the caller when something is wrong, unlike the strict function', async () => {
        await expect(trackActivity({ actor: owner(), payload: { type: 'not_a_type' } })).resolves.toBeUndefined()
        await expect(trackActivityStrict({ actor: owner(), payload: { type: 'not_a_type' } })).rejects.toMatchObject({ statusCode: 400 })
        expect(fakeMongo.collection('activities').docs).toHaveLength(0)

        activityTypes.register('exported_report')
        await trackActivity({ actor: owner(), payload: { type: 'exported_report' } })
        expect(fakeMongo.collection('activities').docs).toHaveLength(1)
    })

    it('can be limited to some types when the app subscribes to the events', async () => {
        subscribeActivityTracking({ types: ['user_login'] })
        await eventBus.publish({ type: 'organization.created', payload: { organizationId, userId: idOf() } })
        await eventBus.publish({ type: 'auth.login_succeeded', payload: { userId: idOf() } })

        expect(fakeMongo.collection('activities').docs.map(doc => doc.type)).toEqual(['user_login'])
    })
})

describe('users', () => {
    beforeEach(() => fakeMongo.reset())

    const insert = async (email: string, extra = {}) => (await fakeMongo.collection('users').insertOne({ email, role: 'user', password: 'hash', ...extra })).insertedId.toHexString()

    it('can read their own account without the password, and nobody else\'s', async () => {
        const ana = await insert('ana@mail.com', { firstName: 'Ana' })
        const bob = await insert('bob@mail.com')

        const own = await getUserById({ id: ana, actor: Actor.fromClaims({ userId: ana }) })

        expect(own).toMatchObject({ email: 'ana@mail.com', firstName: 'Ana' })
        expect(own).not.toHaveProperty('password')
        await expect(getUserById({ id: bob, actor: Actor.fromClaims({ userId: ana }) })).rejects.toMatchObject({ statusCode: 404 })
        await expect(getUserById({ id: ana })).rejects.toMatchObject({ statusCode: 401 })
    })

    it('are listed only by a platform operator, without passwords', async () => {
        const ana = await insert('ana@mail.com')
        const root = await insert('root@mail.com', { role: 'admin' })

        await expect(ListUsersByProps({ where: {}, actor: Actor.fromClaims({ userId: ana }).withProfile({ role: 'user' }) })).rejects.toMatchObject({ statusCode: 403 })
        await expect(ListUsersByProps({ where: {}, actor: Actor.fromClaims({ userId: ana }) })).rejects.toMatchObject({ statusCode: 403 })

        const result = await ListUsersByProps({ where: {}, actor: Actor.fromClaims({ userId: root }).withProfile({ role: 'admin' }), options: { limit: 10 } })
        expect(result.items.map(user => user.email).sort()).toEqual(['ana@mail.com', 'root@mail.com'])
        expect(JSON.stringify(result)).not.toContain('hash')
    })

    it('can close their own account with a reason, and the account is then not found', async () => {
        const ana = await insert('ana@mail.com')
        const actor = Actor.fromClaims({ userId: ana })

        await deleteUser({ id: ana, actor, accountDeletionReason: 'not_useful' })

        expect(fakeMongo.collection('users').docs[0]).toMatchObject({ deletedReason: 'not_useful' })
        expect(fakeMongo.collection('users').docs[0].deletedAt).toBeInstanceOf(Date)
        await expect(getUserById({ id: ana, actor })).rejects.toMatchObject({ statusCode: 404 })
        await expect(deleteUser({ id: ana, actor })).rejects.toMatchObject({ statusCode: 404 })
    })

    it('cannot close the account of another user, and only an operator deletes for good', async () => {
        const ana = await insert('ana@mail.com')
        const bob = await insert('bob@mail.com')
        const root = await insert('root@mail.com', { role: 'admin' })

        await expect(deleteUser({ id: bob, actor: Actor.fromClaims({ userId: ana }) })).rejects.toMatchObject({ statusCode: 404 })
        await expect(deleteUser({ id: bob, hardDelete: true, actor: Actor.fromClaims({ userId: ana }) })).rejects.toMatchObject({ statusCode: 403 })
        expect(await deleteUser({ id: bob, hardDelete: true, actor: Actor.fromClaims({ userId: root }).withProfile({ role: 'admin' }) })).toEqual({ deletedCount: 1 })
        expect(fakeMongo.collection('users').docs).toHaveLength(2)
    })

    it('can change their profile but not the role, and a client cannot change the password with it', async () => {
        const ana = await insert('ana@mail.com')
        const actor = Actor.fromClaims({ userId: ana })

        const updated = await updateUser({ id: ana, actor, payload: { firstName: 'Anita', role: 'admin' } as any })

        expect(updated).toMatchObject({ firstName: 'Anita', role: 'user' })
        await expect(updateUser({ id: ana, actor, payload: { password: 'new-password' } as any })).rejects.toMatchObject({ statusCode: 400 })
        await expect(updateUser({ id: ana, actor, payload: {} })).rejects.toThrow()
    })
})

describe('the limits of the plan as functions', () => {
    const organizationId = idOf()
    const actor = Actor.fromClaims({ userId: idOf() }).withOrganization(organizationId, OrgRole.OWNER)

    beforeEach(() => {
        fakeMongo.reset()
        plans.clear()
        plans.configure({ plans: [{ id: 'free', limits: { ledgers: 1, unlimited: null } }], defaultPlanId: 'free' })
        plans.registerCounter('ledgers', async (scope: Scope) => (scope.organizationId === organizationId ? 1 : 0))
    })

    afterAll(() => plans.clear())

    it('tell if a limit is reached and refuse with 402 when they are asked to enforce it', async () => {
        expect(await checkLimit({ actor, metric: 'ledgers' })).toEqual({ allowed: false, limit: 1, used: 1, planId: 'free' })
        await expect(assertLimit({ actor, metric: 'ledgers' })).rejects.toMatchObject({ statusCode: 402, errorDetails: { metric: 'ledgers', limit: 1, planId: 'free' } })
        expect((await checkLimit({ actor, metric: 'unlimited' })).allowed).toBe(true)
        await expect(checkLimit({ actor })).rejects.toMatchObject({ statusCode: 400 })
    })

    it('are counted for the organization of the actor only', async () => {
        const other = Actor.fromClaims({ userId: idOf() }).withOrganization(idOf(), OrgRole.OWNER)

        expect(await assertLimit({ actor: other, metric: 'ledgers' })).toMatchObject({ allowed: true, used: 0 })
    })
})
