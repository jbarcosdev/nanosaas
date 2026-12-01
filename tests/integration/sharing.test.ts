import { ObjectId } from 'mongodb'
import { Actor } from '@common/base/actor'
import { SharePermission, ShareType } from '@common/base/share'
import { MongoRepository, OrgRole, Scope } from '@common/db'
import { eventBus } from '@common/events'
import { addGroupMember, createGroup, removeGroupMember } from '@modules/groups'
import { addOrganizationMember, createOrganization, membershipCache, removeMember } from '@modules/organizations'
import { listShares, migrateLegacyShares, shareRecord, unshareRecord, withViewer } from '@modules/sharing'
import { fakeMongo } from '../support/fake-mongo-client'

jest.mock('@common/db', () => jest.requireActual('@common/db'))
jest.mock('@common/db/mongo-db.client', () => ({
    MongoClient: class {},
    getMongoDBClient: () => require('../support/fake-mongo-client').fakeMongo,
}))

const documents = new MongoRepository<any>({ collection: 'documents', scoped: true, sharing: true })
const privates = new MongoRepository<any>({ collection: 'privates', scoped: true })

const makeUser = async (email: string, firstName: string) => {
    const { insertedId } = await fakeMongo.collection('users').insertOne({ email, firstName, role: 'user' })

    return { id: insertedId.toHexString(), actor: Actor.fromClaims({ userId: insertedId.toHexString() }) }
}

type Person = Awaited<ReturnType<typeof makeUser>>

const read = async (person: Person, id: string, scope = Scope.canView) => documents.findOne({ where: { _id: documents.parseId(id) }, scope: await withViewer(scope(person.actor), person.actor) })

const edit = async (person: Person, id: string) => documents.patchOne({ where: { _id: documents.parseId(id) }, set: { title: 'edited' }, scope: await withViewer(Scope.canEdit(person.actor), person.actor) })

describe('sharing a record', () => {
    let ana: Person
    let bob: Person
    let carla: Person
    let dan: Person
    let orgA: string
    let orgB: string
    let groupId: string
    let docId: string

    const share = (type: ShareType, id: string, permission: SharePermission, by = ana) => shareRecord({ actor: by.actor, repository: documents, recordId: docId, type, id, permission })

    beforeEach(async () => {
        fakeMongo.reset()
        eventBus.clear()
        membershipCache.clear()
        ana = await makeUser('ana@mail.com', 'Ana')
        bob = await makeUser('bob@mail.com', 'Bob')
        carla = await makeUser('carla@mail.com', 'Carla')
        dan = await makeUser('dan@mail.com', 'Dan')
        orgA = (await createOrganization({ actor: ana.actor, payload: { name: 'Conauto' } }))._id
        orgB = (await createOrganization({ actor: dan.actor, payload: { name: 'Ecuaquimica' } }))._id

        const trusted = Scope.system('test')
        for (const person of [bob, carla]) await addOrganizationMember({ organizationId: orgA, userId: person.id, payload: { role: OrgRole.MEMBER }, scope: trusted })

        const owner = ana.actor.withOrganization(orgA, OrgRole.OWNER)
        groupId = String((await createGroup({ actor: owner, organizationId: orgA, payload: { name: 'Finance' } }))._id)
        await addGroupMember({ actor: owner, organizationId: orgA, groupId, userId: bob.id })

        docId = String((await documents.createOne({ payload: { title: 'Budget' }, scope: Scope.canEdit(ana.actor) }))._id)
    })

    it('keeps a record from everybody but its owner', async () => {
        expect((await read(ana, docId))?.title).toBe('Budget')
        expect(await read(bob, docId)).toBeNull()
        expect(await edit(bob, docId)).toBeNull()
    })

    it('shares with a person with the permission that was given, and nothing more', async () => {
        await share(ShareType.USER, bob.id, SharePermission.READ)

        expect((await read(bob, docId))?.title).toBe('Budget')
        expect(await edit(bob, docId)).toBeNull()
        expect(await read(carla, docId)).toBeNull()

        await share(ShareType.USER, bob.id, SharePermission.WRITE)

        expect((await edit(bob, docId))?.title).toBe('edited')
        expect(await read(bob, docId, Scope.canManage)).toBeNull()
    })

    it('lets only who manages the record change who else has access', async () => {
        await share(ShareType.USER, bob.id, SharePermission.WRITE)

        await expect(share(ShareType.USER, carla.id, SharePermission.READ, bob)).rejects.toMatchObject({ statusCode: 403 })
        await expect(share(ShareType.USER, carla.id, SharePermission.READ, dan)).rejects.toMatchObject({ statusCode: 404 })

        await share(ShareType.USER, bob.id, SharePermission.MANAGE)
        await share(ShareType.USER, carla.id, SharePermission.READ, bob)

        expect((await read(carla, docId))?.title).toBe('Budget')
    })

    it('shares with a group, and the access ends when the person leaves the group', async () => {
        await share(ShareType.GROUP, groupId, SharePermission.READ)

        expect((await read(bob, docId))?.title).toBe('Budget')
        expect(await read(carla, docId)).toBeNull()

        await removeGroupMember({ actor: ana.actor.withOrganization(orgA, OrgRole.OWNER), organizationId: orgA, groupId, userId: bob.id })

        expect(await read(bob, docId)).toBeNull()
    })

    it('shares with an organization, which reaches whoever is in it now and nobody else', async () => {
        await share(ShareType.ORGANIZATION, orgA, SharePermission.READ)

        expect((await read(bob, docId))?.title).toBe('Budget')
        expect((await read(carla, docId))?.title).toBe('Budget')
        expect(await read(dan, docId)).toBeNull()

        await removeMember({ actor: ana.actor.withOrganization(orgA, OrgRole.OWNER), organizationId: orgA, userId: carla.id })
        await addOrganizationMember({ organizationId: orgA, userId: dan.id, payload: { role: OrgRole.MEMBER }, scope: Scope.system('test') })

        expect(await read(carla, docId)).toBeNull()
        expect((await read(dan, docId))?.title).toBe('Budget')
    })

    it('gives the highest permission among everything that reaches the person', async () => {
        await share(ShareType.USER, bob.id, SharePermission.READ)
        await share(ShareType.GROUP, groupId, SharePermission.WRITE)

        expect((await edit(bob, docId))?.title).toBe('edited')
    })

    it('does not share with an organization or a group the person is not in, or with somebody that does not exist', async () => {
        await expect(share(ShareType.ORGANIZATION, orgB, SharePermission.READ)).rejects.toMatchObject({ statusCode: 403 })
        await expect(share(ShareType.USER, new ObjectId().toHexString(), SharePermission.READ)).rejects.toMatchObject({ statusCode: 404 })
        await expect(share(ShareType.GROUP, new ObjectId().toHexString(), SharePermission.READ)).rejects.toMatchObject({ statusCode: 404 })
        await expect(share('team' as ShareType, bob.id, SharePermission.READ)).rejects.toMatchObject({ statusCode: 400 })
        await expect(share(ShareType.USER, bob.id, 'owner' as SharePermission)).rejects.toMatchObject({ statusCode: 400 })
    })

    it('lists the shares of whoever can see the record, and stops sharing', async () => {
        await share(ShareType.USER, bob.id, SharePermission.READ)
        await share(ShareType.ORGANIZATION, orgA, SharePermission.READ)

        const shares = await listShares({ actor: bob.actor, repository: documents, recordId: docId })

        expect(shares.map(item => [item.type, item.id.toHexString(), item.permission])).toEqual([[ShareType.USER, bob.id, 'read'], [ShareType.ORGANIZATION, orgA, 'read']])
        await expect(listShares({ actor: dan.actor, repository: documents, recordId: docId })).rejects.toMatchObject({ statusCode: 404 })

        await unshareRecord({ actor: ana.actor, repository: documents, recordId: docId, type: ShareType.USER, id: bob.id })
        await unshareRecord({ actor: ana.actor, repository: documents, recordId: docId, type: ShareType.ORGANIZATION, id: orgA })

        expect(await read(bob, docId)).toBeNull()
    })

    it('lets a person leave a record that was shared with them, but not remove others', async () => {
        await share(ShareType.USER, bob.id, SharePermission.READ)
        await share(ShareType.USER, carla.id, SharePermission.READ)

        await expect(unshareRecord({ actor: bob.actor, repository: documents, recordId: docId, type: ShareType.USER, id: carla.id })).rejects.toMatchObject({ statusCode: 403 })
        await unshareRecord({ actor: bob.actor, repository: documents, recordId: docId, type: ShareType.USER, id: bob.id })

        expect(await read(bob, docId)).toBeNull()
        expect((await read(carla, docId))?.title).toBe('Budget')
    })

    it('lists what is shared with the person next to what they own', async () => {
        const mine = await documents.createOne({ payload: { title: 'Mine' }, scope: Scope.canEdit(bob.actor) })
        await share(ShareType.GROUP, groupId, SharePermission.READ)

        const found = await documents.findAll({ where: {}, scope: await withViewer(Scope.canView(bob.actor), bob.actor) })

        expect(found.map(item => item.title).sort()).toEqual(['Budget', 'Mine'])
        expect((await documents.findAll({ where: {}, scope: await withViewer(Scope.canView(carla.actor), carla.actor) })).map(item => item.title)).toEqual([])
        expect(String(mine._id)).toBeDefined()
    })

    it('ignores the viewer in a repository that does not share, and lets nobody write sharedWith by payload', async () => {
        const secret = await privates.createOne({ payload: { title: 'Secret' }, scope: Scope.canEdit(ana.actor) })
        const created = await documents.createOne({ payload: { title: 'Hack', sharedWith: [{ type: ShareType.USER, id: bob.id, permission: SharePermission.MANAGE }] }, scope: Scope.canEdit(ana.actor) })

        expect(await privates.findOne({ where: { _id: privates.parseId(String(secret._id)) }, scope: await withViewer(Scope.canView(bob.actor), bob.actor) })).toBeNull()
        expect(await read(bob, String(created._id))).toBeNull()
    })

    it('migrates the old shape of sharedWith with one update that can be repeated', async () => {
        const updateMany = jest.fn(async () => ({ modifiedCount: 2 }))
        const db = { collection: jest.fn(() => ({ updateMany })) } as any

        expect(await migrateLegacyShares(db, ['documents', 'chats'])).toBe(4)

        expect(db.collection).toHaveBeenCalledWith('documents')
        expect(updateMany).toHaveBeenCalledWith({ 'sharedWith.userId': { $exists: true } }, [{ $set: { sharedWith: expect.objectContaining({ $map: expect.anything() }) } }])
    })
})
