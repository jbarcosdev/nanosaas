import { OrgRole, Scope } from '@common/db'
import { eventBus } from '@common/events'
import { Actor } from '@common/base/actor'
import { OrganizationEventType, addOrganizationMember, createOrganization, ensurePersonalOrganization, listOrganizationMembers } from '@modules/organizations'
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

describe('add an organization member', () => {
    const trusted = Scope.system('test: a trusted flow')
    let owner: Actor
    let person: Actor
    let orgId: string

    beforeEach(async () => {
        fakeMongo.reset()
        eventBus.clear()
        owner = await makeUser('owner@mail.com')
        person = await makeUser('person@mail.com')
        orgId = (await createOrganization({ actor: owner, payload: { name: 'Mesa' } }))._id
    })

    it('adds a member from a trusted flow once and publishes it once', async () => {
        const added = jest.fn(async () => undefined)
        eventBus.subscribe(OrganizationEventType.MEMBER_ADDED, added)

        expect(await addOrganizationMember({ scope: trusted, organizationId: orgId, userId: person.userId })).toEqual({ added: true })
        expect(await addOrganizationMember({ scope: trusted, organizationId: orgId, userId: person.userId })).toEqual({ added: false })

        expect(added).toHaveBeenCalledTimes(1)
        expect(await listOrganizationMembers({ actor: owner, organizationId: orgId })).toHaveLength(2)
        expect((await listOrganizationMembers({ actor: owner, organizationId: orgId })).find(member => member.userId === person.userId)?.role).toBe(OrgRole.MEMBER)
    })

    it('asks for members.manage to a person, and for ownership.manage to add an admin', async () => {
        const admin = await makeUser('admin@mail.com')
        await addOrganizationMember({ actor: owner, organizationId: orgId, userId: admin.userId, payload: { role: OrgRole.ADMIN } })

        await expect(addOrganizationMember({ actor: person, organizationId: orgId, userId: person.userId })).rejects.toMatchObject({ statusCode: 404 })
        await expect(addOrganizationMember({ actor: admin, organizationId: orgId, userId: person.userId })).resolves.toEqual({ added: true })
        await expect(addOrganizationMember({ actor: admin, organizationId: orgId, userId: (await makeUser('b@mail.com')).userId, payload: { role: OrgRole.ADMIN } })).rejects.toMatchObject({ statusCode: 403 })
    })

    it('never makes an owner and refuses a missing user or organization', async () => {
        await expect(addOrganizationMember({ scope: trusted, organizationId: orgId, userId: person.userId, payload: { role: OrgRole.OWNER } })).rejects.toMatchObject({ statusCode: 400 })
        await expect(addOrganizationMember({ scope: trusted, organizationId: orgId })).rejects.toMatchObject({ statusCode: 400 })
        await expect(addOrganizationMember({ scope: trusted, organizationId: '64b000000000000000000000', userId: person.userId })).rejects.toMatchObject({ statusCode: 404 })
    })

    it('does not add members to a personal organization', async () => {
        const personal = await ensurePersonalOrganization({ actor: owner })

        await expect(addOrganizationMember({ scope: trusted, organizationId: personal._id, userId: person.userId })).rejects.toMatchObject({ statusCode: 409 })
    })
})
