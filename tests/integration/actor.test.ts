import { ObjectId } from 'mongodb'
import { Actor } from '@common/base/actor'
import { RequestContext } from '@common/base/request-context'
import { Permission, defineRole, roles } from '@common/base'
import { configure, resetConfig } from '@common/config'
import { Scope, OrgRole } from '@common/db'
import { BaseController, createApiHandler, json, HttpStatus, Route } from '@common/http'
import { CurrentUser } from '@common/base/current-user'
import { eventBus } from '@common/events'
import { acceptInvitation, assignMemberRoles, createInvitation, createOrganization, listOrganizations, membershipCache, removeMember, ensurePersonalOrganization } from '@modules/organizations'
import { getBillingAccount } from '@modules/billing'
import { signToken } from '@modules/authentication/helpers/tokens'
import { AuthorizationState, OAuthStateStore } from '@modules/oauth/helpers/authorization-state'
import { OAuthState } from '@modules/oauth/entities'
import { OAuthProviderRegistry } from '@modules/oauth/providers'
import { OAuthPurposeRegistry } from '@modules/oauth/purposes'
import { CompleteAuthorizationUseCase } from '@modules/oauth/use-cases/complete-authorization.use-case'
import { IntegrationPurposeHandler } from '@modules/integrations/purposes/integration.purpose'
import { profileOf } from '@modules/users/helpers/profile'
import { fakeMongo } from '../support/fake-mongo-client'

jest.mock('@common/db', () => jest.requireActual('@common/db'))
jest.mock('@common/db/mongo-db.client', () => ({
    MongoClient: class {},
    getMongoDBClient: () => require('../support/fake-mongo-client').fakeMongo,
}))

const makeUser = async (email: string, firstName?: string) => {
    const { insertedId } = await fakeMongo.collection('users').insertOne({ email, firstName, role: 'user', createdAt: new Date('2026-01-01') })

    return { id: insertedId.toHexString(), actor: Actor.fromClaims({ userId: insertedId.toHexString() }) }
}

describe('Actor', () => {
    beforeEach(() => roles.clear())

    afterAll(() => roles.clear())

    it('is built from the claims of the token and knows nothing else', () => {
        const actor = Actor.fromClaims({ userId: 'u1', sessionId: 's1' })

        expect(actor).toMatchObject({ userId: 'u1', sessionId: 's1', activeOrganizationId: undefined, profile: undefined })
        expect(actor.can(Permission.ORGANIZATION_READ)).toBe(false)
        expect(actor.isAdmin()).toBe(false)
    })

    it('does not change when the organization is added: it gives a new one', () => {
        defineRole({ key: 'accountant', permissions: [Permission.BILLING_READ] })
        const base = Actor.fromClaims({ userId: 'u1' })

        const inOrg = base.withOrganization('org-1', OrgRole.MEMBER, ['accountant'])

        expect(base.activeOrganizationId).toBeUndefined()
        expect(inOrg).not.toBe(base)
        expect(inOrg).toMatchObject({ activeOrganizationId: 'org-1', activeOrganizationRole: OrgRole.MEMBER, activeRoles: ['accountant'] })
        expect(inOrg.can(Permission.BILLING_READ)).toBe(true)
        expect(inOrg.can(Permission.BILLING_MANAGE)).toBe(false)
        expect(Scope.allow(inOrg, Permission.BILLING_READ).organizationId).toBe('org-1')
    })

    it('is a platform admin only when the profile says so, and keeps the organization when it gets a profile', () => {
        const actor = Actor.fromClaims({ userId: 'u1' }).withOrganization('org-1', OrgRole.OWNER).withProfile({ email: 'a@mail.com', role: 'admin' })

        expect(actor.isAdmin()).toBe(true)
        expect(actor.activeOrganizationId).toBe('org-1')
        expect(Actor.fromClaims({ userId: 'u1' }).withProfile({ role: 'user' }).isAdmin()).toBe(false)
    })

    it('can be made from a CurrentUser of the old pattern', () => {
        const old = CurrentUser.fromJSON({ _id: new ObjectId(), email: 'a@mail.com' }).setActiveOrganization('org-1', OrgRole.ADMIN)

        expect(Actor.from(old)).toMatchObject({ userId: old.userId, activeOrganizationId: 'org-1', activeOrganizationRole: OrgRole.ADMIN })
        expect(Actor.from(old).can(Permission.BILLING_MANAGE)).toBe(true)
    })

    it('reads the profile only when it has to, and answers 404 for a user that does not exist', async () => {
        const { actor } = await makeUser('ana@mail.com', 'Ana')

        expect((await profileOf(actor)).email).toBe('ana@mail.com')
        expect(await profileOf(actor.withProfile({ email: 'cached@mail.com' }))).toMatchObject({ email: 'cached@mail.com' })
        await expect(profileOf(Actor.fromClaims({ userId: new ObjectId().toHexString() }))).rejects.toMatchObject({ statusCode: 404 })
    })
})

describe('the old names keep working until 0.3.0', () => {
    beforeEach(() => {
        fakeMongo.reset()
        eventBus.clear()
    })

    it('accepts currentUser in the functions of the modules, as an alias of actor', async () => {
        const { id } = await makeUser('ana@mail.com', 'Ana')
        const old = CurrentUser.fromJSON({ _id: new ObjectId(id), email: 'ana@mail.com' })

        const list = await listOrganizations({ currentUser: old })

        expect(list).toHaveLength(1)
        expect(list[0].personal).toBe(true)
    })

    it('accepts currentSession in the functions of the modules, as an alias of requestContext', async () => {
        const { id } = await makeUser('ana@mail.com')
        const organization = await createOrganization({ actor: Actor.fromClaims({ userId: id }), payload: { name: 'Mesa' } })
        const old = CurrentUser.fromJSON({ _id: new ObjectId(id), email: 'ana@mail.com' }).setActiveOrganization(organization._id, OrgRole.OWNER)

        const account = await getBillingAccount({ currentUser: old })

        expect(account.billingId).toBeDefined()
    })

    it('gives the actor when both are sent', async () => {
        const a = await makeUser('a@mail.com', 'Alice')
        const b = await makeUser('b@mail.com', 'Bob')

        const list = await listOrganizations({ actor: a.actor, currentUser: CurrentUser.fromJSON({ _id: new ObjectId(b.id), email: 'b@mail.com' }) })

        expect(list[0].name).toBe('Alice')
    })
})

class ProbeController extends BaseController {
    protected routes: Record<string, Route> = {
        'GET /plain': { handler: async ({ actor }) => json(HttpStatus.OK, { id: actor!.userId, hasProfile: Boolean(actor!.profile), organization: actor!.activeOrganizationId ?? null }) },
        'GET /profile': { loadUser: true, handler: async ({ actor }) => json(HttpStatus.OK, { email: actor!.profile?.email }) },
        'GET /org': { can: [Permission.ORGANIZATION_READ], handler: async ({ actor, organization }) => json(HttpStatus.OK, { id: actor!.activeOrganizationId, role: organization!.role }) },
        'GET /old': { loadUser: true, handler: async ({ currentUser, currentSession }) => json(HttpStatus.OK, { same: currentUser?.userId, version: currentSession.app?.version }) },
    }
}

const handler = createApiHandler([{ routes: ['GET /plain', 'GET /profile', 'GET /org', 'GET /old'], load: async () => new ProbeController() }])

const call = (routeKey: string, token: string, headers: Record<string, string> = {}) => handler({ routeKey, headers: { authorization: `Bearer ${token}`, ...headers }, requestContext: { http: { method: 'GET', sourceIp: '1.1.1.1' } } })

const tokenOf = (userId: string) => signToken({ audience: 'session', subject: userId, expiresIn: 60, claims: { sid: 'sid-1' } }).token

describe('reads of the database per request', () => {
    let reads: Record<string, number>

    const watch = () => {
        reads = { users: 0, memberships: 0, organizations: 0 }

        for (const name of Object.keys(reads)) {
            const collection = fakeMongo.collection(name) as any
            for (const method of ['findOne', 'find']) {
                const original = collection[method].bind(collection)
                collection[method] = (...args: unknown[]) => {
                    reads[name]++
                    return original(...args)
                }
            }
        }
    }

    beforeEach(() => {
        fakeMongo.reset()
        eventBus.clear()
        membershipCache.clear()
        resetConfig()
    })

    afterAll(() => resetConfig())

    it('reads nothing for a route that only needs who is calling, and the actor comes from the token', async () => {
        const { id } = await makeUser('ana@mail.com')
        watch()

        const response = await call('GET /plain', tokenOf(id))

        expect(JSON.parse(response.body!)).toEqual({ id, hasProfile: false, organization: null })
        expect(reads).toEqual({ users: 0, memberships: 0, organizations: 0 })
    })

    it('reads the user once when the route asks for the profile, and nothing else', async () => {
        const { id } = await makeUser('ana@mail.com')
        watch()

        const response = await call('GET /profile', tokenOf(id))

        expect(JSON.parse(response.body!)).toEqual({ email: 'ana@mail.com' })
        expect(reads).toEqual({ users: 1, memberships: 0, organizations: 0 })
    })

    it('reads one membership for a route with a permission, with the organization sent or not, and never the user', async () => {
        const { id, actor } = await makeUser('ana@mail.com')
        const organization = await ensurePersonalOrganization({ actor })
        watch()

        const withHeader = await call('GET /org', tokenOf(id), { 'x-organization-id': organization._id })
        membershipCache.clear()
        const withoutHeader = await call('GET /org', tokenOf(id))

        expect(JSON.parse(withHeader.body!)).toEqual({ id: organization._id, role: 'owner' })
        expect(JSON.parse(withoutHeader.body!)).toEqual({ id: organization._id, role: 'owner' })
        expect(reads).toEqual({ users: 0, memberships: 2, organizations: 0 })
    })

    it('does not read again inside the cache time, and reads again when a role changes', async () => {
        defineRole({ key: 'accountant', permissions: [Permission.BILLING_READ] })
        const owner = await makeUser('owner@mail.com')
        const member = await makeUser('member@mail.com')
        const organization = await createOrganization({ actor: owner.actor, payload: { name: 'Mesa' } })
        const { token } = await createInvitation({ actor: owner.actor.withOrganization(organization._id, OrgRole.OWNER), organizationId: organization._id, payload: { email: 'member@mail.com' } })
        await acceptInvitation({ actor: member.actor, payload: { token } })
        watch()

        for (let call_ = 0; call_ < 3; call_++) await call('GET /org', tokenOf(member.id), { 'x-organization-id': organization._id })
        expect(reads.memberships).toBe(1)

        await assignMemberRoles({ actor: owner.actor, organizationId: organization._id, userId: member.id, payload: { roles: ['accountant'] } })
        const before = reads.memberships
        await call('GET /org', tokenOf(member.id), { 'x-organization-id': organization._id })
        expect(reads.memberships).toBeGreaterThan(before)
        roles.clear()
    })

    it('stops answering as a member as soon as the member is removed, even with the cache on', async () => {
        const owner = await makeUser('owner@mail.com')
        const member = await makeUser('member@mail.com')
        const organization = await createOrganization({ actor: owner.actor, payload: { name: 'Mesa' } })
        const { token } = await createInvitation({ actor: owner.actor, organizationId: organization._id, payload: { email: 'member@mail.com' } })
        await acceptInvitation({ actor: member.actor, payload: { token } })

        expect((await call('GET /org', tokenOf(member.id), { 'x-organization-id': organization._id })).statusCode).toBe(200)
        await removeMember({ actor: owner.actor, organizationId: organization._id, userId: member.id })

        expect((await call('GET /org', tokenOf(member.id), { 'x-organization-id': organization._id })).statusCode).toBe(404)
    })

    it('does not cache when the time is zero', async () => {
        configure({ membershipCacheTtlSeconds: 0 })
        const { id, actor } = await makeUser('ana@mail.com')
        const organization = await ensurePersonalOrganization({ actor })
        watch()

        for (let attempt = 0; attempt < 3; attempt++) await call('GET /org', tokenOf(id), { 'x-organization-id': organization._id })

        expect(reads.memberships).toBe(3)
    })

    it('answers 400 when the user has no organization and sends none, and 404 for one they do not belong to', async () => {
        const { id } = await makeUser('ana@mail.com')

        expect((await call('GET /org', tokenOf(id))).statusCode).toBe(400)
        expect((await call('GET /org', tokenOf(id), { 'x-organization-id': new ObjectId().toHexString() })).statusCode).toBe(404)
    })

    it('keeps currentUser and currentSession in the routes, as aliases', async () => {
        const { id } = await makeUser('ana@mail.com')

        const response = await call('GET /old', tokenOf(id), { 'x-client-context': JSON.stringify({ client: { app: { version: '9' } } }) })

        expect(JSON.parse(response.body!)).toEqual({ same: id, version: '9' })
    })
})

describe('oauth keeps the organization of who started the flow', () => {
    class MemoryStateStore implements OAuthStateStore {
        items = new Map<string, OAuthState>()

        async save (id: string, state: OAuthState) { this.items.set(id, state) }
        async take (id: string) {
            const state = this.items.get(id)
            this.items.delete(id)
            return state
        }
    }

    const setup = async () => {
        fakeMongo.reset()
        eventBus.clear()
        const owner = await makeUser('ana@mail.com', 'Ana')
        const organization = await createOrganization({ actor: owner.actor, payload: { name: 'Mesa' } })
        const providers = { resolve: () => ({ provider: 'google', exchangeCode: async () => ({ accountId: 'g-1', handle: 'ana@gmail.com', accessToken: 'a', refreshToken: 'r', scopes: ['gmail'] }), missingScopes: () => [] }) } as unknown as OAuthProviderRegistry
        const purposes = new OAuthPurposeRegistry()
        purposes.register(new IntegrationPurposeHandler({ appUrl: 'https://app.example.com', returnPath: '/settings' }))
        const store = new MemoryStateStore()
        const state = new AuthorizationState(store)
        const complete = new CompleteAuthorizationUseCase(state, providers, purposes)
        const begin = (organizationId?: string) => state.create({ provider: 'google', purpose: 'integration', service: 'gmail', userId: owner.id, organizationId, redirectUri: 'x', codeVerifier: 'v' })

        return { owner, organization, complete, begin }
    }

    afterEach(() => resetConfig())

    it('creates the integration in the organization that started it, and redirects in the language of the user', async () => {
        const { organization, complete, begin } = await setup()

        const url = await complete.execute({ provider: 'google', code: 'c', state: await begin(organization._id) })

        expect(url).toBe('https://app.example.com/en/settings/success?service=gmail')
        expect(String(fakeMongo.collection('integrations').docs[0].organizationId)).toBe(organization._id)
    })

    it('does not link anything when the user left the organization in the middle of the flow', async () => {
        const { owner, organization, complete, begin } = await setup()
        const other = await makeUser('other@mail.com')
        const stateId = await begin(organization._id)
        fakeMongo.collection('memberships').docs.length = 0

        await expect(complete.execute({ provider: 'google', code: 'c', state: stateId })).rejects.toMatchObject({ statusCode: 401 })
        expect(fakeMongo.collection('integrations').docs).toHaveLength(0)
        expect(other.id).not.toBe(owner.id)
    })

    it('refuses to create the integration without an organization, as the purpose needs a tenant', async () => {
        const { complete, begin } = await setup()

        await expect(complete.execute({ provider: 'google', code: 'c', state: await begin(undefined) })).resolves.toContain('/error?service=gmail&message=link_failed')
    })
})
