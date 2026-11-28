import { ObjectId } from 'mongodb'
import { OrgRole } from '@common/db'
import { EventBus } from '@common/events'
import { eventBus } from '@common/events'
import { setEmailProvider } from '@common/providers'
import { createOrganization, deleteOrganization, ensurePersonalOrganization, listOrganizations, updateOrganization, createInvitation, acceptInvitation, lookupInvitation, removeMember, changeMemberRole, listOrganizationMembers, resolveOrganization, listInvitations, revokeInvitation, getOrganization } from '@modules/organizations'
import { organizationExtensions, registerOrganizationExtension } from '@modules/organizations'
import { CurrentUser } from '@common/base/current-user'
import { Scope } from '@common/db'
import { Permission, defineRole, permissions, roles } from '@common/base'
import { assignMemberRoles } from '@modules/organizations'
import { fakeMongo } from '../support/fake-mongo-client'

jest.mock('@common/db', () => jest.requireActual('@common/db'))
jest.mock('@common/db/mongo-db.client', () => ({
    MongoClient: class {},
    getMongoDBClient: () => require('../support/fake-mongo-client').fakeMongo,
}))

const makeUser = async (email: string, firstName?: string): Promise<CurrentUser> => {
    const { insertedId } = await fakeMongo.collection('users').insertOne({ email, firstName, role: 'user' })

    return CurrentUser.fromJSON({ _id: insertedId, email, firstName })
}

describe('organizations', () => {
    let owner: CurrentUser
    let admin: CurrentUser
    let member: CurrentUser
    let stranger: CurrentUser
    let orgId: string

    beforeEach(async () => {
        fakeMongo.reset()
        eventBus.clear()
        organizationExtensions.clear()
        roles.clear()
        permissions.register('agents.read', 'agents.observe')
        defineRole({ key: 'accountant', permissions: [Permission.BILLING_READ, Permission.BILLING_MANAGE] })
        defineRole({ key: 'developer', permissions: ['agents.read', 'agents.observe'] })
        defineRole({ key: 'hr', permissions: [Permission.MEMBERS_MANAGE] })
        owner = await makeUser('owner@mail.com', 'Olivia')
        admin = await makeUser('admin@mail.com')
        member = await makeUser('member@mail.com')
        stranger = await makeUser('stranger@mail.com')
        orgId = (await createOrganization({ actor: owner, payload: { name: 'Mesa' } }))._id
    })

    const join = async (user: CurrentUser, role: OrgRole) => {
        const { token } = await createInvitation({ actor: owner, organizationId: orgId, payload: { email: user.email, role } })
        await acceptInvitation({ actor: user, payload: { token } })
    }

    it('creates an organization with the creator as owner', async () => {
        const members = await listOrganizationMembers({ actor: owner, organizationId: orgId })

        expect(members).toMatchObject([{ userId: owner.userId, role: OrgRole.OWNER, email: 'owner@mail.com' }])
    })

    it('creates the personal organization once, names it after the user and lists it', async () => {
        const first = await ensurePersonalOrganization({ actor: owner })
        const second = await ensurePersonalOrganization({ actor: owner })
        const list = await listOrganizations({ actor: owner })

        expect(first).toMatchObject({ name: 'Olivia', personal: true, role: OrgRole.OWNER })
        expect(second._id).toBe(first._id)
        expect(list.map(item => item.name).sort()).toEqual(['Mesa', 'Olivia'])
    })

    it('creates the personal organization when a user lists and has none', async () => {
        const list = await listOrganizations({ actor: stranger })

        expect(list).toHaveLength(1)
        expect(list[0]).toMatchObject({ personal: true })
    })

    it('refuses to delete a personal organization and to invite people to it', async () => {
        const personal = await ensurePersonalOrganization({ actor: owner })

        await expect(deleteOrganization({ actor: owner, organizationId: personal._id })).rejects.toMatchObject({ statusCode: 409 })
        await expect(createInvitation({ actor: owner, organizationId: personal._id, payload: { email: 'x@mail.com', role: OrgRole.MEMBER } })).rejects.toMatchObject({ statusCode: 409 })
    })

    it('lets only owners and admins rename, and hides the organization from strangers', async () => {
        await join(member, OrgRole.MEMBER)
        await join(admin, OrgRole.ADMIN)

        await expect(updateOrganization({ actor: member, organizationId: orgId, payload: { name: 'X' } })).rejects.toMatchObject({ statusCode: 403 })
        await expect(updateOrganization({ actor: stranger, organizationId: orgId, payload: { name: 'X' } })).rejects.toMatchObject({ statusCode: 404 })
        expect(await updateOrganization({ actor: admin, organizationId: orgId, payload: { name: 'Casa Alba' } })).toMatchObject({ name: 'Casa Alba' })
    })

    it('refuses an empty name and does not let the client write the personal flag', async () => {
        await expect(updateOrganization({ actor: owner, organizationId: orgId, payload: { name: '  ' } })).rejects.toMatchObject({ statusCode: 400 })

        await updateOrganization({ actor: owner, organizationId: orgId, payload: { name: 'Mesa 2', personal: true } as any })

        expect((await getOrganization({ actor: owner, organizationId: orgId })).personal).toBeUndefined()
    })

    it('requires the invited email, accepts once and rejects an expired or unknown token', async () => {
        const { token } = await createInvitation({ actor: owner, organizationId: orgId, payload: { email: 'Member@Mail.com', role: OrgRole.MEMBER } })

        expect(await lookupInvitation({ payload: { token } })).toMatchObject({ organizationName: 'Mesa', email: 'member@mail.com', role: OrgRole.MEMBER })
        await expect(acceptInvitation({ actor: stranger, payload: { token } })).rejects.toMatchObject({ statusCode: 403 })
        await acceptInvitation({ actor: member, payload: { token } })
        await expect(acceptInvitation({ actor: member, payload: { token } })).rejects.toMatchObject({ statusCode: 404 })
        await expect(lookupInvitation({ payload: { token: 'nope' } })).rejects.toMatchObject({ statusCode: 404 })
    })

    it('only an owner invites admins, and invitations can be listed and revoked by managers', async () => {
        await join(admin, OrgRole.ADMIN)

        await expect(createInvitation({ actor: admin, organizationId: orgId, payload: { email: 'x@mail.com', role: OrgRole.ADMIN } })).rejects.toMatchObject({ statusCode: 403 })

        const { invitation } = await createInvitation({ actor: admin, organizationId: orgId, payload: { email: 'x@mail.com', role: OrgRole.MEMBER } })
        expect(await listInvitations({ actor: owner, organizationId: orgId })).toHaveLength(1)
        expect(JSON.stringify(await listInvitations({ actor: owner, organizationId: orgId }))).not.toContain('tokenHash')

        await revokeInvitation({ actor: admin, organizationId: orgId, invitationId: String(invitation._id) })
        expect(await listInvitations({ actor: owner, organizationId: orgId })).toHaveLength(0)
    })

    it('applies the rules of removing members', async () => {
        await join(member, OrgRole.MEMBER)
        await join(admin, OrgRole.ADMIN)

        await expect(removeMember({ actor: member, organizationId: orgId, userId: admin.userId })).rejects.toMatchObject({ statusCode: 403 })
        await expect(removeMember({ actor: admin, organizationId: orgId, userId: owner.userId })).rejects.toMatchObject({ statusCode: 409 })
        await removeMember({ actor: member, organizationId: orgId, userId: member.userId })
        await removeMember({ actor: admin, organizationId: orgId, userId: admin.userId })

        expect((await listOrganizationMembers({ actor: owner, organizationId: orgId })).map(item => item.role)).toEqual([OrgRole.OWNER])
    })

    it('lets only the owner change roles and never the owner role', async () => {
        await join(member, OrgRole.MEMBER)

        await expect(changeMemberRole({ actor: member, organizationId: orgId, userId: member.userId, payload: { role: OrgRole.ADMIN } })).rejects.toMatchObject({ statusCode: 403 })
        await changeMemberRole({ actor: owner, organizationId: orgId, userId: member.userId, payload: { role: OrgRole.ADMIN } })
        await expect(changeMemberRole({ actor: owner, organizationId: orgId, userId: owner.userId, payload: { role: OrgRole.MEMBER } })).rejects.toMatchObject({ statusCode: 404 })
    })

    it('refuses to delete an organization with other members and deletes it when alone, publishing the event', async () => {
        await join(member, OrgRole.MEMBER)
        await expect(deleteOrganization({ actor: owner, organizationId: orgId })).rejects.toMatchObject({ statusCode: 409 })
        await removeMember({ actor: owner, organizationId: orgId, userId: member.userId })

        const deleted = jest.fn(async () => undefined)
        eventBus.subscribe('organization.deleted', deleted)
        await deleteOrganization({ actor: owner, organizationId: orgId })

        expect(deleted).toHaveBeenCalledTimes(1)
        await expect(getOrganization({ actor: owner, organizationId: orgId })).rejects.toMatchObject({ statusCode: 404 })
    })

    it('keeps the organization when a required subscriber refuses the deletion', async () => {
        eventBus.subscribe('organization.deleted', async () => { throw new Error('has agents') }, { required: true })

        await expect(deleteOrganization({ actor: owner, organizationId: orgId })).rejects.toMatchObject({ statusCode: 409 })
        expect(await getOrganization({ actor: owner, organizationId: orgId })).toMatchObject({ name: 'Mesa' })
    })

    it('sets the active organization of the user only when they are a member, and builds a scope from it', async () => {
        const resolved = await resolveOrganization({ actor: owner, organizationId: orgId })

        expect(Scope.canManage(resolved).organizationId).toBe(orgId)
        await expect(resolveOrganization({ actor: stranger, organizationId: orgId })).rejects.toMatchObject({ statusCode: 404 })
        await expect(resolveOrganization({ actor: owner, organizationId: new ObjectId().toHexString() })).rejects.toMatchObject({ statusCode: 404 })
    })

    it('keeps the extension data of an organization, and protects what the client cannot write', async () => {
        registerOrganizationExtension({ key: 'branding', clientWritable: true, protectedPaths: ['verified'], fromJSON: (value: any) => value, toJSON: (value: any) => value })
        registerOrganizationExtension({ key: 'billingNotes', clientWritable: false, fromJSON: (value: any) => value, toJSON: (value: any) => value })

        const created = await createOrganization({ actor: owner, payload: { name: 'Vera Dental', branding: { color: '#fff', verified: true }, billingNotes: 'x', properties: { a: 1 } } as any })
        const stored = await fakeMongo.collection('organizations').findOne({ _id: new ObjectId(created._id) })

        expect(stored).toMatchObject({ name: 'Vera Dental', branding: { color: '#fff' } })
        expect(stored!.branding.verified).toBeUndefined()
        expect(stored!.billingNotes).toBeUndefined()
        expect(stored!.properties).toBeUndefined()
    })

    describe('roles of the product', () => {
        it('lets the owner and an admin assign roles of the product, and shows them with the permissions they give', async () => {
            await join(member, OrgRole.MEMBER)
            await join(admin, OrgRole.ADMIN)

            await assignMemberRoles({ actor: owner, organizationId: orgId, userId: member.userId, payload: { roles: ['accountant'] } })
            await assignMemberRoles({ actor: admin, organizationId: orgId, userId: member.userId, payload: { roles: ['accountant', 'developer'] } })

            const members = await listOrganizationMembers({ actor: owner, organizationId: orgId })
            expect(members.find(item => item.userId === member.userId)?.roles).toEqual(['accountant', 'developer'])

            const mine = (await listOrganizations({ actor: member })).find(item => item._id === orgId)!
            expect(mine).toMatchObject({ role: OrgRole.MEMBER, roles: ['accountant', 'developer'] })
            expect(mine.permissions).toEqual(expect.arrayContaining([Permission.BILLING_READ, Permission.BILLING_MANAGE, 'agents.read', 'agents.observe']))
            expect(mine.permissions).not.toContain(Permission.MEMBERS_MANAGE)
        })

        it('takes the roles away by assigning none', async () => {
            await join(member, OrgRole.MEMBER)
            await assignMemberRoles({ actor: owner, organizationId: orgId, userId: member.userId, payload: { roles: ['accountant'] } })
            await assignMemberRoles({ actor: owner, organizationId: orgId, userId: member.userId, payload: { roles: [] } })

            expect((await listOrganizationMembers({ actor: owner, organizationId: orgId })).find(item => item.userId === member.userId)?.roles).toEqual([])
        })

        it('refuses unknown roles, plain members and strangers, and does not touch the owner or an admin without being the owner', async () => {
            await join(member, OrgRole.MEMBER)
            await join(admin, OrgRole.ADMIN)

            await expect(assignMemberRoles({ actor: owner, organizationId: orgId, userId: member.userId, payload: { roles: ['pirate'] } })).rejects.toMatchObject({ statusCode: 400 })
            await expect(assignMemberRoles({ actor: member, organizationId: orgId, userId: member.userId, payload: { roles: ['accountant'] } })).rejects.toMatchObject({ statusCode: 403 })
            await expect(assignMemberRoles({ actor: stranger, organizationId: orgId, userId: member.userId, payload: { roles: ['accountant'] } })).rejects.toMatchObject({ statusCode: 404 })
            await expect(assignMemberRoles({ actor: admin, organizationId: orgId, userId: owner.userId, payload: { roles: ['accountant'] } })).rejects.toMatchObject({ statusCode: 409 })
            await expect(assignMemberRoles({ actor: owner, organizationId: orgId, userId: new ObjectId().toHexString(), payload: { roles: ['accountant'] } })).rejects.toMatchObject({ statusCode: 404 })

            const other = await makeUser('other@mail.com')
            await join(other, OrgRole.ADMIN)
            await expect(assignMemberRoles({ actor: admin, organizationId: orgId, userId: other.userId, payload: { roles: ['accountant'] } })).rejects.toMatchObject({ statusCode: 403 })
            await expect(assignMemberRoles({ actor: owner, organizationId: orgId, userId: other.userId, payload: { roles: ['accountant'] } })).resolves.toEqual({ roles: ['accountant'] })
        })

        it('does not let someone hand out permissions that they do not have', async () => {
            const hr = await makeUser('hr@mail.com')
            await join(hr, OrgRole.MEMBER)
            await join(member, OrgRole.MEMBER)
            await assignMemberRoles({ actor: owner, organizationId: orgId, userId: hr.userId, payload: { roles: ['hr'] } })

            await expect(assignMemberRoles({ actor: hr, organizationId: orgId, userId: member.userId, payload: { roles: ['accountant'] } })).rejects.toMatchObject({ statusCode: 403 })
            await expect(createInvitation({ actor: hr, organizationId: orgId, payload: { email: 'new@mail.com', roles: ['accountant'] } })).rejects.toMatchObject({ statusCode: 403 })
            await expect(assignMemberRoles({ actor: hr, organizationId: orgId, userId: member.userId, payload: { roles: ['hr'] } })).resolves.toEqual({ roles: ['hr'] })
        })

        it('invites with roles that are applied when the invitation is accepted, and an admin cannot invite another admin', async () => {
            await join(admin, OrgRole.ADMIN)

            const { token } = await createInvitation({ actor: admin, organizationId: orgId, payload: { email: 'member@mail.com', roles: ['developer'] } })
            expect(await lookupInvitation({ payload: { token } })).toMatchObject({ role: OrgRole.MEMBER, roles: ['developer'] })
            const accepted = await acceptInvitation({ actor: member, payload: { token } })

            expect(accepted).toMatchObject({ role: OrgRole.MEMBER, roles: ['developer'] })
            expect(accepted.permissions).toContain('agents.observe')
            await expect(createInvitation({ actor: admin, organizationId: orgId, payload: { email: 'x@mail.com', role: OrgRole.ADMIN } })).rejects.toMatchObject({ statusCode: 403 })
            await expect(createInvitation({ actor: owner, organizationId: orgId, payload: { email: 'x@mail.com', roles: ['pirate'] } })).rejects.toMatchObject({ statusCode: 400 })
        })

        it('puts the permissions in the user when the organization is resolved, so they can be checked at once', async () => {
            await join(member, OrgRole.MEMBER)
            await assignMemberRoles({ actor: owner, organizationId: orgId, userId: member.userId, payload: { roles: ['accountant'] } })

            const resolved = await resolveOrganization({ actor: member, organizationId: orgId })

            expect(resolved.can(Permission.BILLING_READ)).toBe(true)
            expect(resolved.can('agents.observe')).toBe(false)
            expect(Scope.allow(resolved, Permission.BILLING_MANAGE).organizationId).toBe(orgId)
        })

        it('lets a role with the members permission invite and remove, but not delete the organization or change the base roles', async () => {
            const hr = await makeUser('hr@mail.com')
            await join(hr, OrgRole.MEMBER)
            await join(member, OrgRole.MEMBER)
            await assignMemberRoles({ actor: owner, organizationId: orgId, userId: hr.userId, payload: { roles: ['hr'] } })

            await expect(removeMember({ actor: hr, organizationId: orgId, userId: member.userId })).resolves.toBeUndefined()
            await expect(deleteOrganization({ actor: hr, organizationId: orgId })).rejects.toMatchObject({ statusCode: 403 })
            await expect(changeMemberRole({ actor: hr, organizationId: orgId, userId: hr.userId, payload: { role: OrgRole.ADMIN } })).rejects.toMatchObject({ statusCode: 403 })
        })
    })
})
