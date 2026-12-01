import { OrgRole, Scope } from '@common/db'
import { eventBus } from '@common/events'
import { Actor } from '@common/base/actor'
import {
    MembershipSource,
    acceptInvitation,
    acceptPendingInvitations,
    addOrganizationMember,
    assignMemberRoles,
    changeMemberRole,
    createInvitation,
    createManagedOrganization,
    findOrganizationByDomain,
    listInvitations,
    listOrganizationMembers,
    removeMember,
    revokeInvitation,
} from '@modules/organizations'
import { actorFor } from '../support/actors'
import { fakeMongo } from '../support/fake-mongo-client'

jest.mock('@common/db', () => jest.requireActual('@common/db'))
jest.mock('@common/db/mongo-db.client', () => ({
    MongoClient: class {},
    getMongoDBClient: () => require('../support/fake-mongo-client').fakeMongo,
}))

const makeUser = async (email: string): Promise<Actor> => {
    const { insertedId } = await fakeMongo.collection('users').insertOne({ email, role: 'user' })

    return actorFor({ _id: insertedId, email })
}

describe('members and invitations from a trusted flow', () => {
    const trusted = Scope.system('test: a trusted flow')
    let organizationId: string

    beforeEach(async () => {
        fakeMongo.reset()
        eventBus.clear()
        organizationId = (await createManagedOrganization({ scope: trusted, payload: { name: 'Conauto', source: 'panel', domains: ['conauto.com.ec'] } }))._id
    })

    it('finds an organization by the domain of an email', async () => {
        expect(await findOrganizationByDomain({ scope: trusted, domain: 'Conauto.com.ec' })).toMatchObject({ _id: organizationId })
        expect(await findOrganizationByDomain({ scope: trusted, domain: 'other.com' })).toBeNull()
        await expect(findOrganizationByDomain({ domain: 'conauto.com.ec' })).rejects.toMatchObject({ statusCode: 403 })
    })

    it('adds a member with the origin that the flow says and nobody else can say it', async () => {
        const ana = await makeUser('ana@conauto.com.ec')
        const admin = await makeUser('admin@conauto.com.ec')
        await addOrganizationMember({ scope: trusted, organizationId, userId: admin.userId, payload: { role: OrgRole.ADMIN, source: 'panel' } })
        await addOrganizationMember({ actor: admin, organizationId, userId: ana.userId, payload: { source: 'domain' } })

        const members = await listOrganizationMembers({ scope: trusted, organizationId })

        expect(members.find(member => member.userId === admin.userId)?.source).toBe('panel')
        expect(members.find(member => member.userId === ana.userId)?.source).toBeUndefined()
    })

    it('removes a member and changes roles with no actor', async () => {
        const ana = await makeUser('ana@conauto.com.ec')
        await addOrganizationMember({ scope: trusted, organizationId, userId: ana.userId })

        await changeMemberRole({ scope: trusted, organizationId, userId: ana.userId, payload: { role: OrgRole.ADMIN } })
        expect((await listOrganizationMembers({ scope: trusted, organizationId }))[0].role).toBe(OrgRole.ADMIN)

        await removeMember({ scope: trusted, organizationId, userId: ana.userId })
        expect(await listOrganizationMembers({ scope: trusted, organizationId })).toEqual([])
        await expect(removeMember({ scope: trusted, organizationId, userId: ana.userId })).rejects.toMatchObject({ statusCode: 404 })
        await expect(assignMemberRoles({ scope: trusted, organizationId, userId: ana.userId, payload: { roles: [] } })).rejects.toMatchObject({ statusCode: 404 })
    })

    it('invites, lists and revokes with no actor', async () => {
        const { invitation, token } = await createInvitation({ scope: trusted, organizationId, createdBy: '64b000000000000000000001', payload: { email: 'Ana@Conauto.com.ec' } })

        expect(token).toBeTruthy()
        expect(invitation).toMatchObject({ email: 'ana@conauto.com.ec', role: OrgRole.MEMBER })
        expect(await listInvitations({ scope: trusted, organizationId })).toHaveLength(1)

        await revokeInvitation({ scope: trusted, organizationId, invitationId: String(invitation._id) })
        expect(await listInvitations({ scope: trusted, organizationId })).toEqual([])
        await expect(createInvitation({ scope: trusted, organizationId: '64b000000000000000000009', payload: { email: 'a@b.com' } })).rejects.toMatchObject({ statusCode: 404 })
    })

    it('joins a person to every organization that invited their email, once', async () => {
        const other = (await createManagedOrganization({ scope: trusted, payload: { name: 'Ecuaquimica' } }))._id
        await createInvitation({ scope: trusted, organizationId, payload: { email: 'ana@conauto.com.ec' } })
        await createInvitation({ scope: trusted, organizationId: other, payload: { email: 'ana@conauto.com.ec', role: OrgRole.ADMIN } })
        await createInvitation({ scope: trusted, organizationId: other, payload: { email: 'luis@conauto.com.ec' } })
        const ana = await makeUser('ana@conauto.com.ec')

        const joined = await acceptPendingInvitations({ scope: trusted, userId: ana.userId, email: 'Ana@conauto.com.ec' })

        expect(joined.organizationIds.sort()).toEqual([organizationId, other].sort())
        expect((await listOrganizationMembers({ scope: trusted, organizationId: other }))[0]).toMatchObject({ role: OrgRole.ADMIN, source: MembershipSource.INVITATION })
        expect(await acceptPendingInvitations({ scope: trusted, userId: ana.userId, email: 'ana@conauto.com.ec' })).toEqual({ organizationIds: [] })
        expect(await listInvitations({ scope: trusted, organizationId })).toEqual([])
        expect(await listInvitations({ scope: trusted, organizationId: other })).toHaveLength(1)
        await expect(acceptPendingInvitations({ userId: ana.userId, email: 'ana@conauto.com.ec' })).rejects.toMatchObject({ statusCode: 403 })
    })

    it('marks the members that accept an invitation with its origin', async () => {
        const { token } = await createInvitation({ scope: trusted, organizationId, payload: { email: 'ana@conauto.com.ec' } })
        const ana = await makeUser('ana@conauto.com.ec')

        await acceptInvitation({ actor: ana, payload: { token } })

        expect((await listOrganizationMembers({ scope: trusted, organizationId }))[0].source).toBe(MembershipSource.INVITATION)
    })
})
