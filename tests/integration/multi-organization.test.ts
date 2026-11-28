import { ObjectId } from 'mongodb'
import { Actor } from '@common/base/actor'
import { CurrentUser } from '@common/base/current-user'
import { Permission, defineRole, permissions, roles } from '@common/base'
import { MongoRepository, OrgRole, Scope } from '@common/db'
import { eventBus } from '@common/events'
import { BaseController, createApiHandler, HttpStatus, json, Route } from '@common/http'
import { signToken } from '@modules/authentication/helpers/tokens'
import { getBillingAccount, listBillingAccounts } from '@modules/billing'
import { createIntegration, listIntegrations } from '@modules/integrations'
import { acceptInvitation, assignMemberRoles, createInvitation, createOrganization, deleteOrganization, listOrganizations, removeMember, updateOrganization, membershipCache, listOrganizationMembers } from '@modules/organizations'
import { fakeMongo } from '../support/fake-mongo-client'

jest.mock('@common/db', () => jest.requireActual('@common/db'))
jest.mock('@common/db/mongo-db.client', () => ({
    MongoClient: class {},
    getMongoDBClient: () => require('../support/fake-mongo-client').fakeMongo,
}))

class ProbeController extends BaseController {
    protected routes: Record<string, Route> = {
        'GET /billing': { can: [Permission.BILLING_MANAGE], handler: async ({ organization }) => json(HttpStatus.OK, { organization: organization!.id, role: organization!.role }) },
    }
}

const handler = createApiHandler([{ routes: ['GET /billing'], load: async () => new ProbeController() }])

const callAs = (userId: string, organizationId: string) => handler({
    routeKey: 'GET /billing',
    headers: { authorization: `Bearer ${signToken({ audience: 'session', subject: userId, expiresIn: 60 }).token}`, 'x-organization-id': organizationId },
    requestContext: { http: { method: 'GET', sourceIp: '1.1.1.1' } },
})

const makeUser = async (email: string, firstName?: string) => {
    const { insertedId } = await fakeMongo.collection('users').insertOne({ email, firstName, role: 'user' })

    return { id: insertedId.toHexString(), actor: Actor.fromClaims({ userId: insertedId.toHexString() }) }
}

describe('a user with a role in each organization', () => {
    let olivia: Awaited<ReturnType<typeof makeUser>>
    let bob: Awaited<ReturnType<typeof makeUser>>
    let ana: Awaited<ReturnType<typeof makeUser>>
    let orgA: string
    let orgB: string

    const inA = () => ana.actor.withOrganization(orgA, OrgRole.ADMIN)
    const inB = () => ana.actor.withOrganization(orgB, OrgRole.MEMBER)

    beforeEach(async () => {
        fakeMongo.reset()
        eventBus.clear()
        membershipCache.clear()
        roles.clear()
        olivia = await makeUser('olivia@mail.com', 'Olivia')
        bob = await makeUser('bob@mail.com', 'Bob')
        ana = await makeUser('ana@mail.com', 'Ana')
        orgA = (await createOrganization({ actor: olivia.actor, payload: { name: 'Grupo A' } }))._id
        orgB = (await createOrganization({ actor: bob.actor, payload: { name: 'Empresa B' } }))._id

        const admin = await createInvitation({ actor: olivia.actor, organizationId: orgA, payload: { email: 'ana@mail.com', role: OrgRole.ADMIN } })
        await acceptInvitation({ actor: ana.actor, payload: { token: admin.token } })
        const member = await createInvitation({ actor: bob.actor, organizationId: orgB, payload: { email: 'ana@mail.com', role: OrgRole.MEMBER } })
        await acceptInvitation({ actor: ana.actor, payload: { token: member.token } })
    })

    afterAll(() => roles.clear())

    it('has one membership per organization, each with its own role', async () => {
        const memberships = fakeMongo.collection('memberships').docs.filter(doc => String(doc.userId) === ana.id)

        expect(memberships.map(doc => [String(doc.organizationId), doc.role]).sort()).toEqual([[orgA, 'admin'], [orgB, 'member']].sort())
    })

    it('is told apart in the list: admin with all the permissions here, member with the basics there', async () => {
        const list = await listOrganizations({ actor: ana.actor })
        const a = list.find(item => item._id === orgA)!
        const b = list.find(item => item._id === orgB)!

        expect(a.role).toBe(OrgRole.ADMIN)
        expect(a.permissions).toEqual(expect.arrayContaining([Permission.BILLING_MANAGE, Permission.MEMBERS_MANAGE, Permission.INTEGRATIONS_MANAGE]))
        expect(a.permissions).not.toContain(Permission.ORGANIZATION_DELETE)
        expect(b.role).toBe(OrgRole.MEMBER)
        expect(b.permissions).toEqual([Permission.MEMBERS_READ, Permission.ORGANIZATION_READ])
    })

    it('is an admin only where it is one: the same token passes in A and is refused in B, whatever the order and the cache', async () => {
        for (const [organizationId, status] of [[orgA, 200], [orgB, 403], [orgA, 200], [orgB, 403], [orgB, 403]] as const) {
            expect((await callAs(ana.id, organizationId)).statusCode).toBe(status)
        }

        expect(JSON.parse((await callAs(ana.id, orgA)).body!)).toEqual({ organization: orgA, role: 'admin' })
    })

    it('cannot use the rights of A to act in B, even when it names B explicitly', async () => {
        await expect(createInvitation({ actor: inA(), organizationId: orgB, payload: { email: 'x@mail.com' } })).rejects.toMatchObject({ statusCode: 403 })
        await expect(updateOrganization({ actor: inA(), organizationId: orgB, payload: { name: 'Mine now' } })).rejects.toMatchObject({ statusCode: 403 })
        await expect(assignMemberRoles({ actor: inA(), organizationId: orgB, userId: bob.id, payload: { roles: [] } })).rejects.toMatchObject({ statusCode: 403 })
        await expect(removeMember({ actor: inA(), organizationId: orgB, userId: bob.id })).rejects.toMatchObject({ statusCode: 403 })
        expect((await listOrganizationMembers({ actor: inB(), organizationId: orgB })).map(member => member.userId).sort()).toEqual([ana.id, bob.id].sort())
    })

    it('does what an admin does in A, but not what only the owner does', async () => {
        await expect(createInvitation({ actor: inA(), organizationId: orgA, payload: { email: 'new@mail.com' } })).resolves.toBeDefined()
        await expect(updateOrganization({ actor: inA(), organizationId: orgA, payload: { name: 'Grupo A S.A.' } })).resolves.toMatchObject({ name: 'Grupo A S.A.' })
        await expect(deleteOrganization({ actor: inA(), organizationId: orgA })).rejects.toMatchObject({ statusCode: 403 })
        await expect(createInvitation({ actor: inA(), organizationId: orgA, payload: { email: 'x@mail.com', role: OrgRole.ADMIN } })).rejects.toMatchObject({ statusCode: 403 })
    })

    it('keeps the data of each organization apart, for the same user', async () => {
        permissions.register('agents.read')
        defineRole({ key: 'viewer', permissions: [Permission.BILLING_READ, Permission.INTEGRATIONS_READ] })
        await assignMemberRoles({ actor: bob.actor, organizationId: orgB, userId: ana.id, payload: { roles: ['viewer'] } })
        const inBWithRole = ana.actor.withOrganization(orgB, OrgRole.MEMBER, ['viewer'])

        await getBillingAccount({ actor: inA() })
        await createIntegration({ actor: inA(), payload: { service: 'gmail', externalAccountId: 'g-1', handle: 'a@gmail.com' } })

        expect(await listBillingAccounts({ actor: inA() })).toHaveLength(1)
        expect(await listBillingAccounts({ actor: inBWithRole })).toHaveLength(0)
        expect((await listIntegrations({ actor: inA() })).items).toHaveLength(1)
        expect((await listIntegrations({ actor: inBWithRole })).items).toHaveLength(0)
    })

    it('loses a role in one organization without losing the other', async () => {
        await removeMember({ actor: bob.actor, organizationId: orgB, userId: ana.id })

        expect((await callAs(ana.id, orgB)).statusCode).toBe(404)
        expect((await callAs(ana.id, orgA)).statusCode).toBe(200)
        expect((await listOrganizations({ actor: ana.actor })).map(item => item._id)).toContain(orgA)
    })

    it('cannot be given a second membership in the same organization', async () => {
        const again = await createInvitation({ actor: olivia.actor, organizationId: orgA, payload: { email: 'ana@mail.com', role: OrgRole.MEMBER } })
        await acceptInvitation({ actor: ana.actor, payload: { token: again.token } })

        expect(fakeMongo.collection('memberships').docs.filter(doc => String(doc.userId) === ana.id && String(doc.organizationId) === orgA)).toHaveLength(1)
        expect((await callAs(ana.id, orgA)).statusCode).toBe(200)
    })
})

describe('the scope of an operator', () => {
    const orgA = new ObjectId().toHexString()
    const orgB = new ObjectId().toHexString()
    const operator = { userId: new ObjectId().toHexString(), isAdmin: () => true }
    const repository = () => new MongoRepository<any>({ collection: 'things', scoped: true, tenant: true })

    beforeEach(async () => {
        fakeMongo.reset()
        const things = fakeMongo.collection('things')
        await things.insertOne({ name: 'a1', organizationId: new ObjectId(orgA) })
        await things.insertOne({ name: 'a2', organizationId: new ObjectId(orgA) })
        await things.insertOne({ name: 'b1', organizationId: new ObjectId(orgB) })
    })

    it('sees every organization when it is not limited, which is what a platform operator does', async () => {
        expect((await repository().findAll({ scope: Scope.asAdmin(operator) })).map(item => item.name).sort()).toEqual(['a1', 'a2', 'b1'])
    })

    it('sees only one organization when it is limited to it, for reading, counting and changing', async () => {
        const scope = Scope.asAdmin(operator, { organizationId: orgA })

        expect((await repository().findAll({ scope })).map(item => item.name).sort()).toEqual(['a1', 'a2'])
        expect(await repository().count({ scope })).toBe(2)
        expect(await repository().findOne({ scope, where: { name: 'b1' } })).toBeNull()
        expect(await repository().updateMany({ scope, where: {}, payload: { seen: true } })).toBe(2)
        expect(fakeMongo.collection('things').docs.filter(doc => doc.seen)).toHaveLength(2)
        expect(await repository().deleteMany({ scope, where: {} })).toBe(2)
        expect(fakeMongo.collection('things').docs.map(doc => doc.name)).toEqual(['b1'])
    })

    it('creates in the organization it is limited to, whatever the payload says', async () => {
        const created = await repository().createOne({ scope: Scope.asAdmin(operator, { organizationId: orgA }), payload: { name: 'new', organizationId: new ObjectId(orgB) } })

        expect(String(created.organizationId)).toBe(orgA)
    })

    it('is still refused to whoever is not an operator, limited or not', () => {
        const user = { userId: new ObjectId().toHexString(), isAdmin: () => false }

        expect(() => Scope.asAdmin(user, { organizationId: orgA })).toThrow(expect.objectContaining({ statusCode: 403 }))
        expect(() => Scope.asAdmin(undefined)).toThrow(expect.objectContaining({ statusCode: 401 }))
    })

    it('does not change what a system scope or a repository without organizations does', async () => {
        const plain = new MongoRepository<any>({ collection: 'things', scoped: true, ownerField: '_id' })

        expect((await repository().findAll({ scope: Scope.system('test') })).length).toBe(3)
        expect((await plain.findAll({ scope: Scope.asAdmin(operator, { organizationId: orgA }) })).length).toBe(3)
    })
})
