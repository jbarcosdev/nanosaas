import { ObjectId } from 'mongodb'

const findOne = jest.fn()
const insertOne = jest.fn(async () => ({ insertedId: new ObjectId() }))

jest.mock('@common/db/mongo-db.client', () => ({
    getMongoDBClient: () => ({
        db: async () => ({ collection: () => ({ findOne, insertOne }) }),
    }),
}))

import { MongoRepository } from '@common/db/mongo-db.repository'
import { OrgRole } from '@common/db/org-role'
import { Scope } from '@common/db/scope'

const USER = new ObjectId().toString()
const ORG = new ObjectId().toString()

const member = (role?: OrgRole, organizationId: string | undefined = ORG) => ({ userId: USER, activeOrganizationId: organizationId, activeOrganizationRole: role, isAdmin: () => false })
const tenantRepo = () => new MongoRepository<any>({ database: 'app', collection: 'things', scoped: true, tenant: true })

describe('organization scope', () => {
    beforeEach(() => jest.clearAllMocks())

    it('carries the organization of a member and refuses a user with no role', () => {
        expect(Scope.canView(member(OrgRole.MEMBER)).organizationId).toBe(ORG)
        expect(() => Scope.canView(member(undefined))).toThrow()
    })

    it('lets a member view and edit but only an owner or admin manage', () => {
        expect(() => Scope.canEdit(member(OrgRole.MEMBER))).not.toThrow()
        expect(() => Scope.canManage(member(OrgRole.MEMBER))).toThrow()
        expect(() => Scope.canManage(member(OrgRole.ADMIN))).not.toThrow()
        expect(() => Scope.canManage(member(OrgRole.OWNER))).not.toThrow()
    })

    it('filters a tenant repository by organization, not by owner', async () => {
        await tenantRepo().findOne({ scope: Scope.canView(member(OrgRole.MEMBER)), where: { name: 'a' } })

        const filter = findOne.mock.calls[0][0]
        expect(JSON.stringify(filter)).toContain('organizationId')
        expect(JSON.stringify(filter)).not.toContain('ownerId')
    })

    it('refuses to read or write a tenant repository without an organization in the scope', async () => {
        const personal = Scope.canView({ userId: USER, isAdmin: () => false })

        await expect(tenantRepo().findOne({ scope: personal, where: { name: 'a' } })).rejects.toMatchObject({ statusCode: 400 })
        expect(findOne).not.toHaveBeenCalled()
    })

    it('lets a trusted scope read a tenant repository across organizations', async () => {
        await tenantRepo().findOne({ scope: Scope.system('test'), where: { name: 'a' } })

        expect(JSON.stringify(findOne.mock.calls[0][0])).not.toContain('organizationId')
    })

    it('stamps the organization on create and ignores one sent by the client', async () => {
        await tenantRepo().createOne({ scope: Scope.canEdit(member(OrgRole.MEMBER)), payload: { name: 'a', organizationId: new ObjectId() } })

        const document = (insertOne.mock.calls[0] as any[])[0]
        expect(String(document.organizationId)).toBe(ORG)
        expect(String(document.ownerId)).toBe(USER)
    })

    it('does not filter by organization a repository that is not tenant', async () => {
        await new MongoRepository<any>({ database: 'app', collection: 'plain', scoped: true }).findOne({ scope: Scope.canView(member(OrgRole.MEMBER)) })

        expect(JSON.stringify(findOne.mock.calls[0][0])).not.toContain('organizationId')
    })
})
