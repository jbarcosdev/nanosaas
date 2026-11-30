import { Actor } from '@common/base/actor'
import { Scope } from '@common/db'
import { eventBus } from '@common/events'
import { createOrganization, listOrganizations, removeOrganizationAvatar, setOrganizationAvatar, updateOrganization } from '@modules/organizations'
import { getUserById, removeUserAvatar, setUserAvatar, updateUser } from '@modules/users'
import { actorFor } from '../support/actors'
import { fakeMongo } from '../support/fake-mongo-client'

jest.mock('@common/db', () => jest.requireActual('@common/db'))
jest.mock('@common/db/mongo-db.client', () => ({
    MongoClient: class {},
    getMongoDBClient: () => require('../support/fake-mongo-client').fakeMongo,
}))

const PHOTO = 'https://cdn.example.com/users/1/avatar/abc.webp'

const makeUser = async (email: string): Promise<{ id: string, actor: Actor }> => {
    const { insertedId } = await fakeMongo.collection('users').insertOne({ email, role: 'user' })

    return { id: String(insertedId), actor: actorFor({ _id: insertedId, email }) }
}

describe('avatar of a user', () => {
    beforeEach(() => {
        fakeMongo.reset()
        eventBus.clear()
    })

    it('is set by the user, comes back in the user and can be removed', async () => {
        const { id, actor } = await makeUser('ana@mail.com')

        expect((await setUserAvatar({ id, payload: { avatarUrl: PHOTO }, actor })).avatarUrl).toBe(PHOTO)
        expect((await getUserById({ id, actor }))?.avatarUrl).toBe(PHOTO)

        expect((await removeUserAvatar({ id, actor })).avatarUrl).toBeUndefined()
        expect((await getUserById({ id, actor }))?.avatarUrl).toBeUndefined()
    })

    it('is not set by another user or without a session', async () => {
        const ana = await makeUser('ana@mail.com')
        const luis = await makeUser('luis@mail.com')

        await expect(setUserAvatar({ id: ana.id, payload: { avatarUrl: PHOTO }, actor: luis.actor })).rejects.toMatchObject({ statusCode: 403 })
        await expect(setUserAvatar({ id: ana.id, payload: { avatarUrl: PHOTO } })).rejects.toMatchObject({ statusCode: 401 })
        await expect(removeUserAvatar({ id: ana.id, actor: luis.actor })).rejects.toMatchObject({ statusCode: 403 })
        expect((await getUserById({ id: ana.id, actor: ana.actor }))?.avatarUrl).toBeUndefined()
    })

    it('can be set by a trusted flow that has no session', async () => {
        const { id, actor } = await makeUser('ana@mail.com')

        await setUserAvatar({ id, payload: { avatarUrl: PHOTO }, scope: Scope.system('test') })

        expect((await getUserById({ id, actor }))?.avatarUrl).toBe(PHOTO)
    })

    it('only accepts an https url', async () => {
        const { id, actor } = await makeUser('ana@mail.com')

        for (const avatarUrl of ['http://cdn.example.com/a.webp', 'javascript:alert(1)', 'not a url', '', `https://cdn.example.com/${'a'.repeat(2100)}`, undefined])
            await expect(setUserAvatar({ id, payload: { avatarUrl: avatarUrl as string }, actor })).rejects.toMatchObject({ statusCode: 400 })
    })

    it('cannot be written through the generic update of the user', async () => {
        const { id, actor } = await makeUser('ana@mail.com')

        await updateUser({ id, payload: { firstName: 'Ana', avatarUrl: PHOTO }, actor })

        expect((await getUserById({ id, actor }))?.avatarUrl).toBeUndefined()
    })
})

describe('avatar of an organization', () => {
    beforeEach(() => {
        fakeMongo.reset()
        eventBus.clear()
    })

    it('is set by who can update the organization and comes back in the views', async () => {
        const owner = await makeUser('owner@mail.com')
        const organization = await createOrganization({ payload: { name: 'Mesa' }, actor: owner.actor })

        const updated = await setOrganizationAvatar({ organizationId: organization._id, payload: { avatarUrl: PHOTO }, actor: owner.actor })
        const listed = await listOrganizations({ actor: owner.actor })

        expect(updated.avatarUrl).toBe(PHOTO)
        expect(listed.find((item) => item._id === organization._id)?.avatarUrl).toBe(PHOTO)

        expect((await removeOrganizationAvatar({ organizationId: organization._id, actor: owner.actor })).avatarUrl).toBeUndefined()
        expect((await listOrganizations({ actor: owner.actor })).find((item) => item._id === organization._id)?.avatarUrl).toBeUndefined()
    })

    it('is not set by someone outside the organization or with an invalid url', async () => {
        const owner = await makeUser('owner@mail.com')
        const stranger = await makeUser('stranger@mail.com')
        const organization = await createOrganization({ payload: { name: 'Mesa' }, actor: owner.actor })

        await expect(setOrganizationAvatar({ organizationId: organization._id, payload: { avatarUrl: PHOTO }, actor: stranger.actor })).rejects.toMatchObject({ statusCode: 404 })
        await expect(setOrganizationAvatar({ organizationId: organization._id, payload: { avatarUrl: 'http://cdn.example.com/a.webp' }, actor: owner.actor })).rejects.toMatchObject({ statusCode: 400 })
    })

    it('cannot be written through the generic update of the organization', async () => {
        const owner = await makeUser('owner@mail.com')
        const organization = await createOrganization({ payload: { name: 'Mesa' }, actor: owner.actor })

        const updated = await updateOrganization({ organizationId: organization._id, payload: { name: 'Mesa Alba', avatarUrl: PHOTO }, actor: owner.actor })

        expect(updated.name).toBe('Mesa Alba')
        expect(updated.avatarUrl).toBeUndefined()
    })
})
