import { ObjectId } from 'mongodb'
import jwt from 'jsonwebtoken'
import { CurrentUser } from '@common/base/current-user'
import { Permission, permissions } from '@common/base/permission'
import { defineRole, roles } from '@common/base/role-catalog'
import { OrgRole } from '@common/db/org-role'
import { Scope } from '@common/db/scope'
import { issueDelegatedToken, verifyDelegatedToken, DelegationRule } from '@modules/authentication'

const AUDIENCE = 'tenant-admin'

const rules: DelegationRule[] = [
    { permission: 'agents.observe', scope: 'observe' },
    { permission: 'agents.traces', scope: 'traces' },
    { permission: 'agents.data.read', scope: 'data.read' },
    { permission: 'agents.configure', scope: 'configure' },
]

const user = (role: OrgRole, productRoles: string[] = []) => CurrentUser.fromJSON({ _id: new ObjectId(), email: 'a@mail.com' }).setActiveOrganization(new ObjectId().toHexString(), role, productRoles)

describe('delegated tokens', () => {
    beforeAll(() => {
        permissions.register('agents.observe', 'agents.traces', 'agents.data.read', 'agents.configure')
        defineRole({ key: 'developer', permissions: ['agents.observe', 'agents.traces'] })
        defineRole({ key: 'accountant', permissions: [Permission.BILLING_READ] })
    })

    afterAll(() => roles.clear())

    it('carries only the scopes that the permissions of the user allow', () => {
        const developer = user(OrgRole.MEMBER, ['developer'])

        const { token, scopes } = issueDelegatedToken({ actor: developer, audience: AUDIENCE, rules })
        const actor = verifyDelegatedToken(token, AUDIENCE)

        expect(scopes).toEqual(['observe', 'traces'])
        expect(actor.scopes).toEqual(['observe', 'traces'])
        expect(actor.userId).toBe(developer.userId)
        expect(actor.organizationId).toBe(developer.activeOrganizationId)
        expect(() => actor.require('observe')).not.toThrow()
        expect(() => actor.require('data.read')).toThrow(expect.objectContaining({ statusCode: 403 }))
    })

    it('gives an owner and an admin every scope', () => {
        for (const role of [OrgRole.OWNER, OrgRole.ADMIN]) expect(issueDelegatedToken({ actor: user(role), audience: AUDIENCE, rules }).scopes).toEqual(['observe', 'traces', 'data.read', 'configure'])
    })

    it('refuses to issue a token to a member or an accountant, who have no permission over the agents', () => {
        expect(() => issueDelegatedToken({ actor: user(OrgRole.MEMBER), audience: AUDIENCE, rules })).toThrow(expect.objectContaining({ statusCode: 403 }))
        expect(() => issueDelegatedToken({ actor: user(OrgRole.MEMBER, ['accountant']), audience: AUDIENCE, rules })).toThrow(expect.objectContaining({ statusCode: 403 }))
    })

    it('expires, is only valid for its audience and cannot be forged or taken for a session', () => {
        const owner = user(OrgRole.OWNER)
        const { token } = issueDelegatedToken({ actor: owner, audience: AUDIENCE, rules })
        const expired = jwt.sign({ scopes: ['observe'] }, 'test-secret', { issuer: 'nanosaas', audience: AUDIENCE, subject: 'u', expiresIn: -10, keyid: 'v1' })

        expect((jwt.decode(token) as any).exp - (jwt.decode(token) as any).iat).toBe(600)
        expect(() => verifyDelegatedToken(token, 'session')).toThrow(expect.objectContaining({ statusCode: 401 }))
        expect(() => verifyDelegatedToken(expired, AUDIENCE)).toThrow(expect.objectContaining({ statusCode: 401 }))
        expect(() => verifyDelegatedToken('nope', AUDIENCE)).toThrow(expect.objectContaining({ statusCode: 401 }))
        expect(() => verifyDelegatedToken(jwt.sign({ scopes: ['configure'] }, 'other', { issuer: 'nanosaas', audience: AUDIENCE, subject: 'u' }), AUDIENCE)).toThrow(expect.objectContaining({ statusCode: 401 }))
    })

    it('is an admin actor for the scope of the tenant, with the user of the control plane for the audit', () => {
        const actor = verifyDelegatedToken(issueDelegatedToken({ actor: user(OrgRole.OWNER), audience: AUDIENCE, rules }).token, AUDIENCE)

        const scope = Scope.asAdmin({ userId: actor.userId, isAdmin: () => actor.isAdmin() })

        expect(scope.trusted).toBe(true)
        expect(scope.userId).toBe(actor.userId)
    })
})
