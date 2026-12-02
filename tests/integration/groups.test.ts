import { OrgRole, Scope } from '@common/db'
import { eventBus } from '@common/events'
import { Actor } from '@common/base/actor'
import { ErrorMessage, HttpStatus } from '@common/error'
import { acceptInvitation, createInvitation, createOrganization, listOrganizationMembers, removeMember } from '@modules/organizations'
import { addGroupMember, createGroup, deleteGroup, getGroup, listGroupMembers, listGroups, listGroupsOfUser, registerGroupSubscribers, removeGroupMember, removeUserGroups, updateGroup } from '@modules/groups'
import { actorFor } from '../support/actors'
import { fakeMongo } from '../support/fake-mongo-client'

jest.mock('@common/db', () => jest.requireActual('@common/db'))
jest.mock('@common/db/mongo-db.client', () => ({
    MongoClient: class {},
    getMongoDBClient: () => require('../support/fake-mongo-client').fakeMongo,
}))

const makeUser = async (email: string, firstName?: string): Promise<Actor> => {
    const { insertedId } = await fakeMongo.collection('users').insertOne({ email, firstName, role: 'user' })

    return actorFor({ _id: insertedId, email, firstName })
}

const status = async (promise: Promise<unknown>): Promise<number | undefined> => {
    try {
        await promise

        return undefined
    } catch (error: any) {
        return error.statusCode
    }
}

describe('groups', () => {
    let owner: Actor
    let admin: Actor
    let member: Actor
    let other: Actor
    let stranger: Actor
    let orgId: string
    let otherOrgId: string

    const join = async (user: Actor, role: OrgRole, organizationId = orgId, inviter = owner) => {
        const { token } = await createInvitation({ actor: inviter, organizationId, payload: { email: user.profile?.email, role } })
        await acceptInvitation({ actor: user, payload: { token } })
    }

    beforeEach(async () => {
        fakeMongo.reset()
        eventBus.clear()
        registerGroupSubscribers()
        owner = await makeUser('owner@mail.com', 'Olivia')
        admin = await makeUser('admin@mail.com')
        member = await makeUser('member@mail.com', 'Marta')
        other = await makeUser('other@mail.com')
        stranger = await makeUser('stranger@mail.com')
        orgId = (await createOrganization({ actor: owner, payload: { name: 'Mesa' } }))._id
        otherOrgId = (await createOrganization({ actor: stranger, payload: { name: 'Casa Alba' } }))._id
        await join(admin, OrgRole.ADMIN)
        await join(member, OrgRole.MEMBER)
        await join(other, OrgRole.MEMBER)
    })

    it('lists the members of the organization and of a group with their photo', async () => {
        const avatarUrl = 'https://cdn.example.com/users/1/avatar/abc.webp'
        await fakeMongo.collection('users').updateOne({ email: 'member@mail.com' }, { $set: { avatarUrl } })
        const groupId = String((await createGroup({ actor: owner, organizationId: orgId, payload: { name: 'Finance' } }))._id)
        await addGroupMember({ actor: owner, organizationId: orgId, groupId, userId: member.userId })

        const members = await listOrganizationMembers({ actor: owner, organizationId: orgId })

        expect(members.find(item => item.userId === member.userId)?.avatarUrl).toBe(avatarUrl)
        expect(members.find(item => item.userId === other.userId)?.avatarUrl).toBeUndefined()
        expect((await listGroupMembers({ actor: owner, organizationId: orgId, groupId }))[0].avatarUrl).toBe(avatarUrl)
    })

    it('lets owners and admins create, rename and list groups', async () => {
        const group = await createGroup({ actor: owner, organizationId: orgId, payload: { name: ' Marketing ', description: 'Campaigns' } })
        await createGroup({ actor: admin, organizationId: orgId, payload: { name: 'Finance' } })

        expect(group).toMatchObject({ name: 'Marketing', description: 'Campaigns' })

        await updateGroup({ actor: admin, organizationId: orgId, groupId: String(group._id), payload: { name: 'Growth', description: '' } })
        const groups = await listGroups({ actor: owner, organizationId: orgId })

        expect(groups.map(item => item.name)).toEqual(['Finance', 'Growth'])
        expect(groups.find(item => item.name === 'Growth')?.description).toBeUndefined()
        expect(await getGroup({ actor: owner, organizationId: orgId, groupId: String(group._id) })).toMatchObject({ name: 'Growth' })
    })

    it('refuses a plain member to manage or list groups', async () => {
        expect(await status(createGroup({ actor: member, organizationId: orgId, payload: { name: 'Sales' } }))).toBe(HttpStatus.FORBIDDEN)
        expect(await status(listGroups({ actor: member, organizationId: orgId }))).toBe(HttpStatus.FORBIDDEN)
    })

    it('rejects an empty name and a repeated name of the same organization', async () => {
        await createGroup({ actor: owner, organizationId: orgId, payload: { name: 'Sales' } })

        expect(await status(createGroup({ actor: owner, organizationId: orgId, payload: { name: '   ' } }))).toBe(HttpStatus.BAD_REQUEST)
        await expect(createGroup({ actor: owner, organizationId: orgId, payload: { name: 'sales' } })).rejects.toMatchObject({ statusCode: HttpStatus.CONFLICT, errorMessage: ErrorMessage.GROUP_NAME_TAKEN })
        await expect(createGroup({ actor: stranger, organizationId: otherOrgId, payload: { name: 'Sales' } })).resolves.toMatchObject({ name: 'Sales' })
    })

    it('keeps the groups of an organization away from another one', async () => {
        const group = await createGroup({ actor: owner, organizationId: orgId, payload: { name: 'Sales' } })

        expect(await listGroups({ actor: stranger, organizationId: otherOrgId })).toEqual([])
        expect(await status(getGroup({ actor: stranger, organizationId: otherOrgId, groupId: String(group._id) }))).toBe(HttpStatus.NOT_FOUND)
        expect(await status(listGroups({ actor: stranger, organizationId: orgId }))).toBe(HttpStatus.NOT_FOUND)
        expect(await status(addGroupMember({ actor: stranger, organizationId: otherOrgId, groupId: String(group._id), userId: stranger.userId }))).toBe(HttpStatus.NOT_FOUND)
    })

    it('adds members of the organization only, once, and lists them', async () => {
        const group = await createGroup({ actor: owner, organizationId: orgId, payload: { name: 'Sales' } })
        const groupId = String(group._id)

        await addGroupMember({ actor: owner, organizationId: orgId, groupId, userId: member.userId })
        await addGroupMember({ actor: owner, organizationId: orgId, groupId, userId: member.userId })

        expect(await status(addGroupMember({ actor: owner, organizationId: orgId, groupId, userId: stranger.userId }))).toBe(HttpStatus.NOT_FOUND)
        expect(await status(addGroupMember({ actor: owner, organizationId: orgId, groupId, userId: undefined }))).toBe(HttpStatus.BAD_REQUEST)
        expect(await listGroupMembers({ actor: owner, organizationId: orgId, groupId })).toMatchObject([{ userId: member.userId, email: 'member@mail.com', firstName: 'Marta' }])

        await removeGroupMember({ actor: owner, organizationId: orgId, groupId, userId: member.userId })

        expect(await listGroupMembers({ actor: owner, organizationId: orgId, groupId })).toEqual([])
        expect(await status(removeGroupMember({ actor: owner, organizationId: orgId, groupId, userId: member.userId }))).toBe(HttpStatus.NOT_FOUND)
    })

    it('answers the groups of a user to the user and to those who can read groups', async () => {
        const sales = await createGroup({ actor: owner, organizationId: orgId, payload: { name: 'Sales' } })
        const finance = await createGroup({ actor: owner, organizationId: orgId, payload: { name: 'Finance' } })
        await addGroupMember({ actor: owner, organizationId: orgId, groupId: String(sales._id), userId: member.userId })
        await addGroupMember({ actor: owner, organizationId: orgId, groupId: String(finance._id), userId: member.userId })
        await addGroupMember({ actor: owner, organizationId: orgId, groupId: String(sales._id), userId: other.userId })

        expect((await listGroupsOfUser({ actor: member, organizationId: orgId })).map(item => item.name)).toEqual(['Finance', 'Sales'])
        expect((await listGroupsOfUser({ actor: admin, organizationId: orgId, userId: member.userId })).map(item => item.name)).toEqual(['Finance', 'Sales'])
        expect(await status(listGroupsOfUser({ actor: member, organizationId: orgId, userId: other.userId }))).toBe(HttpStatus.FORBIDDEN)
        expect(await listGroupsOfUser({ actor: stranger, organizationId: orgId })).toEqual([])
        expect(await listGroupsOfUser({ actor: member, organizationId: otherOrgId })).toEqual([])
    })

    it('works without an actor in a trusted scope that names the organization', async () => {
        const trusted = Scope.system('test: a trusted flow')
        const group = await createGroup({ scope: trusted, organizationId: orgId, payload: { name: 'Sales' } })
        await addGroupMember({ scope: trusted, organizationId: orgId, groupId: String(group._id), userId: member.userId })

        expect((await listGroupsOfUser({ scope: trusted, organizationId: orgId, userId: member.userId })).map(item => item.name)).toEqual(['Sales'])
        expect(await status(createGroup({ scope: trusted, payload: { name: 'Finance' } }))).toBe(HttpStatus.BAD_REQUEST)
    })

    it('drops the memberships of a group when it is deleted', async () => {
        const group = await createGroup({ actor: owner, organizationId: orgId, payload: { name: 'Sales' } })
        await addGroupMember({ actor: owner, organizationId: orgId, groupId: String(group._id), userId: member.userId })

        await deleteGroup({ actor: owner, organizationId: orgId, groupId: String(group._id) })

        expect(await listGroups({ actor: owner, organizationId: orgId })).toEqual([])
        expect(await listGroupsOfUser({ actor: member, organizationId: orgId })).toEqual([])
        expect(await status(deleteGroup({ actor: owner, organizationId: orgId, groupId: String(group._id) }))).toBe(HttpStatus.NOT_FOUND)
    })

    it('drops the groups of a member that leaves the organization', async () => {
        const group = await createGroup({ actor: owner, organizationId: orgId, payload: { name: 'Sales' } })
        await addGroupMember({ actor: owner, organizationId: orgId, groupId: String(group._id), userId: member.userId })

        await removeMember({ actor: owner, organizationId: orgId, userId: member.userId })

        expect(await listGroupMembers({ actor: owner, organizationId: orgId, groupId: String(group._id) })).toEqual([])
    })

    it('drops every membership of a deleted user', async () => {
        const group = await createGroup({ actor: owner, organizationId: orgId, payload: { name: 'Sales' } })
        await addGroupMember({ actor: owner, organizationId: orgId, groupId: String(group._id), userId: member.userId })

        await removeUserGroups({ userId: member.userId })

        expect(await listGroupMembers({ actor: owner, organizationId: orgId, groupId: String(group._id) })).toEqual([])
    })
})
