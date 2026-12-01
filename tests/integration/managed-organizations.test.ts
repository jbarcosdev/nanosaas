import { configure, resetConfig } from '@common/config'
import { Scope } from '@common/db'
import { eventBus } from '@common/events'
import { Actor } from '@common/base/actor'
import { OrganizationEventType, addOrganizationMember, createManagedOrganization, createOrganization, deleteManagedOrganization, deleteOrganization, getManagedOrganization, listManagedOrganizations, listOrganizations, listOrganizationMembers, updateManagedOrganization, updateOrganization } from '@modules/organizations'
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

describe('organizations without an owner', () => {
    const trusted = Scope.system('test: a trusted flow')

    beforeEach(() => {
        fakeMongo.reset()
        eventBus.clear()
    })

    it('creates one from a trusted flow with no member and publishes it', async () => {
        const created = jest.fn(async () => undefined)
        eventBus.subscribe(OrganizationEventType.CREATED, created)

        const organization = await createManagedOrganization({ scope: trusted, createdBy: '64b000000000000000000001', payload: { name: ' Ecuaquimica ', source: 'panel', externalId: 'cust-1', domains: ['Ecuaquimica.com'] } })

        expect(organization).toMatchObject({ name: 'Ecuaquimica', source: 'panel', externalId: 'cust-1', domains: ['ecuaquimica.com'], createdBy: '64b000000000000000000001' })
        expect(created).toHaveBeenCalledTimes(1)
        expect(await listOrganizationMembersOf(organization._id)).toEqual([])
        expect(await getManagedOrganization({ scope: trusted, organizationId: organization._id })).toMatchObject({ name: 'Ecuaquimica' })
    })

    it('asks for a trusted flow', async () => {
        const person = await makeUser('ana@mesa.com')

        await expect(createManagedOrganization({ actor: person, payload: { name: 'Mesa' } })).rejects.toMatchObject({ statusCode: 403 })
        await expect(listManagedOrganizations({ actor: person } as any)).rejects.toMatchObject({ statusCode: 403 })
    })

    it('keeps externalId and domains unique and lists only the ones that are not personal', async () => {
        await createManagedOrganization({ scope: trusted, payload: { name: 'Conauto', source: 'api', externalId: 'c-1', domains: ['conauto.com.ec'] } })
        const owner = await makeUser('owner@mail.com')
        await createOrganization({ actor: owner, payload: { name: 'Mesa' } })

        await expect(createManagedOrganization({ scope: trusted, payload: { name: 'Other', externalId: 'c-1' } })).rejects.toMatchObject({ statusCode: 409 })
        await expect(createManagedOrganization({ scope: trusted, payload: { name: 'Other', domains: ['conauto.com.ec'] } })).rejects.toMatchObject({ statusCode: 409 })
        await expect(createManagedOrganization({ scope: trusted, payload: { name: ' ' } })).rejects.toMatchObject({ statusCode: 400 })
        expect((await listManagedOrganizations({ scope: trusted })).map(item => item.name).sort()).toEqual(['Conauto', 'Mesa'])
    })

    it('updates, clears and moves the domains of one, and deletes it with its members', async () => {
        const deleted = jest.fn(async () => undefined)
        eventBus.subscribe(OrganizationEventType.DELETED, deleted)
        const organization = await createManagedOrganization({ scope: trusted, payload: { name: 'Conauto', domains: ['conauto.com.ec'] } })
        const person = await makeUser('ana@conauto.com.ec')
        await addOrganizationMember({ scope: trusted, organizationId: organization._id, userId: person.userId })

        const renamed = await updateManagedOrganization({ scope: trusted, organizationId: organization._id, payload: { name: 'Grupo Conauto', domains: ['conauto.com.ec', 'conauto.ec'] } })
        expect(renamed).toMatchObject({ name: 'Grupo Conauto', domains: ['conauto.com.ec', 'conauto.ec'] })

        const cleared = await updateManagedOrganization({ scope: trusted, organizationId: organization._id, payload: { domains: null } })
        expect(cleared.domains).toBeUndefined()
        await expect(updateManagedOrganization({ scope: trusted, organizationId: organization._id, payload: {} })).rejects.toMatchObject({ statusCode: 400 })

        const withLogo = await updateManagedOrganization({ scope: trusted, organizationId: organization._id, payload: { avatarUrl: 'https://cdn.example.com/logo.webp' } })
        expect(withLogo.avatarUrl).toBe('https://cdn.example.com/logo.webp')
        await expect(updateManagedOrganization({ scope: trusted, organizationId: organization._id, payload: { avatarUrl: 'http://cdn.example.com/logo.webp' } })).rejects.toMatchObject({ statusCode: 400 })
        expect((await updateManagedOrganization({ scope: trusted, organizationId: organization._id, payload: { avatarUrl: null } })).avatarUrl).toBeUndefined()

        await deleteManagedOrganization({ scope: trusted, organizationId: organization._id })

        expect(deleted).toHaveBeenCalledTimes(1)
        await expect(getManagedOrganization({ scope: trusted, organizationId: organization._id })).rejects.toMatchObject({ statusCode: 404 })
        expect(fakeMongo.collection('memberships').docs).toHaveLength(0)
    })

    it('does not let the people of an organization with an origin rename or delete it', async () => {
        const organization = await createManagedOrganization({ scope: trusted, payload: { name: 'Conauto', source: 'panel' } })
        const admin = await makeUser('admin@conauto.com.ec')
        await addOrganizationMember({ scope: trusted, organizationId: organization._id, userId: admin.userId, payload: { role: 'admin' as any } })

        await expect(updateOrganization({ actor: admin, organizationId: organization._id, payload: { name: 'Mine' } })).rejects.toMatchObject({ statusCode: 409 })
        await expect(deleteOrganization({ actor: admin, organizationId: organization._id })).rejects.toMatchObject({ statusCode: 403 })
    })

    it('lists only the organizations of a person when the users have no personal one', async () => {
        const organization = await createManagedOrganization({ scope: trusted, payload: { name: 'Conauto' } })
        const ana = await makeUser('ana@conauto.com.ec')
        await addOrganizationMember({ scope: trusted, organizationId: organization._id, userId: ana.userId })
        configure({ personalOrganization: false })

        try {
            expect((await listOrganizations({ actor: ana })).map(item => item.name)).toEqual(['Conauto'])
        } finally {
            resetConfig()
        }

        expect((await listOrganizations({ actor: ana })).map(item => item.name).sort()).toEqual(['ana', 'Conauto'].sort())
    })

    const listOrganizationMembersOf = async (organizationId: string) => listOrganizationMembers({ scope: trusted, organizationId })
})
