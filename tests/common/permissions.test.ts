import { ObjectId } from 'mongodb'
import { CurrentUser } from '@common/base/current-user'
import { Permission, permissions } from '@common/base/permission'
import { defineRole, roles } from '@common/base/role-catalog'
import { OrgRole } from '@common/db/org-role'
import { Scope } from '@common/db/scope'

const user = (role: OrgRole, productRoles: string[] = []) => CurrentUser.fromJSON({ _id: new ObjectId(), email: 'a@mail.com' }).setActiveOrganization(new ObjectId().toHexString(), role, productRoles)

describe('roles and permissions', () => {
    beforeEach(() => roles.clear())

    afterAll(() => roles.clear())

    it('gives the owner everything, the admin everything except deleting the organization and the ownership, and the member only the basics', () => {
        expect(roles.permissionsOf(OrgRole.OWNER).has(Permission.ORGANIZATION_DELETE)).toBe(true)
        expect(roles.permissionsOf(OrgRole.ADMIN).has(Permission.ORGANIZATION_DELETE)).toBe(false)
        expect(roles.permissionsOf(OrgRole.ADMIN).has(Permission.OWNERSHIP_MANAGE)).toBe(false)
        expect(roles.permissionsOf(OrgRole.ADMIN).has(Permission.BILLING_MANAGE)).toBe(true)
        expect([...roles.permissionsOf(OrgRole.MEMBER)].sort()).toEqual([Permission.MEMBERS_READ, Permission.ORGANIZATION_READ])
    })

    it('lets the owner and the admin do what the product registers later, without touching them', () => {
        permissions.register('agents.observe')

        expect(roles.permissionsOf(OrgRole.OWNER).has('agents.observe')).toBe(true)
        expect(roles.permissionsOf(OrgRole.ADMIN).has('agents.observe')).toBe(true)
        expect(roles.permissionsOf(OrgRole.MEMBER).has('agents.observe')).toBe(false)
    })

    it('adds up the permissions of the roles of the product on top of the base role', () => {
        permissions.register('agents.read', 'agents.observe')
        defineRole({ key: 'accountant', permissions: [Permission.BILLING_READ, Permission.BILLING_MANAGE] })
        defineRole({ key: 'developer', permissions: ['agents.read', 'agents.observe'] })

        const accountant = roles.permissionsOf(OrgRole.MEMBER, ['accountant'])
        const developer = roles.permissionsOf(OrgRole.MEMBER, ['developer'])
        const both = roles.permissionsOf(OrgRole.MEMBER, ['accountant', 'developer'])

        expect(accountant.has(Permission.BILLING_READ)).toBe(true)
        expect(accountant.has('agents.read')).toBe(false)
        expect(developer.has('agents.observe')).toBe(true)
        expect(developer.has(Permission.BILLING_READ)).toBe(false)
        expect(both.has(Permission.BILLING_MANAGE) && both.has('agents.read')).toBe(true)
    })

    it('refuses to define a role with an unknown permission, to redefine a base role or to give a role every permission', () => {
        expect(() => defineRole({ key: 'ghost', permissions: ['nope.nope'] })).toThrow('nope.nope')
        expect(() => defineRole({ key: 'owner', permissions: [] })).toThrow('base role')
        expect(() => defineRole({ key: 'god', permissions: '*' })).toThrow()
    })

    it('refuses roles of the product that nobody defined', () => {
        defineRole({ key: 'accountant', permissions: [Permission.BILLING_READ] })

        expect(roles.toProductRoles(['accountant', 'accountant'])).toEqual(['accountant'])
        expect(() => roles.toProductRoles(['accountant', 'pirate'])).toThrow()
    })

    it('answers what the user can do from the roles of the active organization', () => {
        defineRole({ key: 'accountant', permissions: [Permission.BILLING_READ] })

        expect(user(OrgRole.MEMBER, ['accountant']).can(Permission.BILLING_READ)).toBe(true)
        expect(user(OrgRole.MEMBER, ['accountant']).can(Permission.BILLING_READ, Permission.BILLING_MANAGE)).toBe(false)
        expect(user(OrgRole.MEMBER).can(Permission.BILLING_READ)).toBe(false)
        expect(user(OrgRole.MEMBER).can()).toBe(false)
    })

    describe('Scope.allow', () => {
        it('gives a scope of the active organization only when the user has every permission', () => {
            defineRole({ key: 'accountant', permissions: [Permission.BILLING_READ] })
            const accountant = user(OrgRole.MEMBER, ['accountant'])

            expect(Scope.allow(accountant, Permission.BILLING_READ).organizationId).toBe(accountant.activeOrganizationId)
            expect(() => Scope.allow(accountant, Permission.BILLING_MANAGE)).toThrow(expect.objectContaining({ statusCode: 403 }))
            expect(() => Scope.allow(user(OrgRole.MEMBER), Permission.BILLING_READ)).toThrow(expect.objectContaining({ statusCode: 403 }))
        })

        it('needs an organization and an authenticated user, and a call with no permission is refused', () => {
            const personal = CurrentUser.fromJSON({ _id: new ObjectId(), email: 'a@mail.com' })

            expect(() => Scope.allow(personal, Permission.BILLING_READ)).toThrow(expect.objectContaining({ statusCode: 400 }))
            expect(() => Scope.allow(undefined, Permission.BILLING_READ)).toThrow(expect.objectContaining({ statusCode: 401 }))
            expect(() => Scope.allow(user(OrgRole.OWNER))).toThrow(expect.objectContaining({ statusCode: 403 }))
        })

        it('keeps the self scope out of the organization, so a member can still manage their own account', () => {
            const member = user(OrgRole.MEMBER)

            expect(Scope.self(member).organizationId).toBeUndefined()
            expect(Scope.self(member).trusted).toBe(false)
        })
    })
})
