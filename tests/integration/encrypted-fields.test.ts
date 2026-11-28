import { ObjectId } from 'mongodb'
import { Actor } from '@common/base/actor'
import { CipherPurpose, DecryptionError, DecryptionFailure, dataContext, decrypt, encrypt, generateEncryptionKey, keyIdOf, reencrypt } from '@common/crypto'
import { configure, resetConfig } from '@common/config'
import { MongoRepository, OrgRole, Scope } from '@common/db'
import { eventBus } from '@common/events'
import { createIntegration, getIntegration, listIntegrations, updateIntegration } from '@modules/integrations'
import { IntegrationRepository } from '@modules/integrations/repositories'
import { fakeMongo } from '../support/fake-mongo-client'

jest.mock('@common/db', () => jest.requireActual('@common/db'))
jest.mock('@common/db/mongo-db.client', () => ({
    MongoClient: class {},
    getMongoDBClient: () => require('../support/fake-mongo-client').fakeMongo,
}))

const COLLECTION = 'vault'

const scope = Scope.system('test')

const repository = () => new MongoRepository<any>({ collection: COLLECTION, scoped: true, encrypted: ['credentials.token', 'apiKey'] })

const raw = () => fakeMongo.collection(COLLECTION).docs

const plainOf = (doc: Record<string, any>, path: string): string => decrypt(path.split('.').reduce<any>((node, part) => node[part], doc) as string, { purpose: CipherPurpose.DATA, context: dataContext(COLLECTION, doc._id, path) })

const failure = async (promise: Promise<unknown>): Promise<unknown> => {
    try {
        await promise
    } catch (error) {
        return error instanceof DecryptionError ? error.reason : (error as Error).message
    }

    return undefined
}

describe('encrypted fields of a repository', () => {
    beforeEach(() => {
        fakeMongo.reset()
        resetConfig()
    })

    afterAll(() => resetConfig())

    describe('creating', () => {
        it('stores the field encrypted, tied to its document, and reads it back as plain text', async () => {
            const created = await repository().createOne({ scope, payload: { name: 'a', credentials: { token: 'token-1', kind: 'oauth' }, apiKey: 'key-1' } })

            const [doc] = raw()
            expect(doc.credentials.token).toMatch(/^ENC:v2:/)
            expect(doc.apiKey).toMatch(/^ENC:v2:/)
            expect(doc.credentials.kind).toBe('oauth')
            expect(JSON.stringify(doc)).not.toContain('token-1')
            expect(plainOf(doc, 'credentials.token')).toBe('token-1')
            expect(String(doc._id)).toBe(String(created._id))
            expect(await repository().findOne({ scope, where: { _id: doc._id } })).toMatchObject({ credentials: { token: 'token-1', kind: 'oauth' }, apiKey: 'key-1' })
        })

        it('answers what it created in plain text, not the encrypted values', async () => {
            const created: any = await repository().createOne({ scope, payload: { credentials: { token: 'token-1' } } })

            expect(created.credentials.token).toBe('token-1')
        })

        it('leaves alone a document that has none of the fields, and ignores the ones that are null or missing', async () => {
            await repository().createOne({ scope, payload: { name: 'plain' } })
            await repository().createOne({ scope, payload: { name: 'nulls', apiKey: null, credentials: { token: undefined, kind: 'x' } } })

            expect(await repository().findAll({ scope })).toHaveLength(2)
            expect(raw()[0].apiKey).toBeUndefined()
        })

        it('gives each document of createMany its own id in the context', async () => {
            await repository().createMany({ scope, payload: [{ apiKey: 'one' }, { apiKey: 'two' }] as any })

            expect(raw().map(doc => plainOf(doc, 'apiKey')).sort()).toEqual(['one', 'two'])
            expect((await repository().findAll({ scope })).map((doc: any) => doc.apiKey).sort()).toEqual(['one', 'two'])
        })

        it.each([
            ['an empty text', { apiKey: '' }],
            ['a number', { apiKey: 42 }],
            ['an object', { apiKey: { value: 'x' } }],
            ['a value that is already encrypted', { apiKey: 'ENC:v2:1:AAAA' }],
        ])('refuses %s', async (_name, payload) => {
            await expect(repository().createOne({ scope, payload })).rejects.toThrow()
            expect(raw()).toHaveLength(0)
        })

        it('uses the id that the payload brings when it is trusted, in the context', async () => {
            const _id = new ObjectId()
            await repository().createOne({ scope, payload: { _id, apiKey: 'fixed' } as any })

            expect(plainOf(raw()[0], 'apiKey')).toBe('fixed')
            expect(String(raw()[0]._id)).toBe(String(_id))
        })
    })

    describe('what a value is tied to', () => {
        it('does not open if it is copied to another document', async () => {
            await repository().createOne({ scope, payload: { name: 'one', apiKey: 'secret-one' } })
            await repository().createOne({ scope, payload: { name: 'two', apiKey: 'secret-two' } })
            raw()[1].apiKey = raw()[0].apiKey

            const error: any = await repository().findAll({ scope }).catch(caught => caught)

            expect(error).toBeInstanceOf(DecryptionError)
            expect(error.reason).toBe(DecryptionFailure.AUTHENTICATION_FAILED)
            expect(error.details).toMatchObject({ collection: COLLECTION, id: String(raw()[1]._id), path: 'apiKey' })
            expect(error.message).not.toContain('secret-one')
        })

        it('does not open if it is moved to another field of the same document', async () => {
            await repository().createOne({ scope, payload: { apiKey: 'secret', credentials: { token: 'token' } } })
            raw()[0].credentials.token = raw()[0].apiKey

            expect(await failure(repository().findAll({ scope }))).toBe(DecryptionFailure.AUTHENTICATION_FAILED)
        })

        it('opens in the logical collection, so a prefix of the collections does not break it', async () => {
            const created = await new MongoRepository<any>({ collection: 'integrations', scoped: true, encrypted: ['apiKey'] }).createOne({ scope, payload: { apiKey: 'secret' } })
            const [doc] = fakeMongo.collection('integrations').docs
            fakeMongo.collection('ol_integrations').docs.push(doc)
            configure({ collectionPrefix: 'ol_' })

            expect((await new MongoRepository<any>({ collection: 'integrations', scoped: true, encrypted: ['apiKey'] }).findOne({ scope, where: { _id: created._id } }))?.apiKey).toBe('secret')
        })
    })

    describe('what is in the database and should not be', () => {
        it('is refused when a value is plain text, unless the migration switch is on', async () => {
            fakeMongo.collection(COLLECTION).docs.push({ _id: new ObjectId(), apiKey: 'plain-in-the-database' })

            expect(await failure(repository().findAll({ scope }))).toBe(DecryptionFailure.NOT_ENCRYPTED)

            configure({ allowPlaintext: true })
            expect((await repository().findAll({ scope }))[0]).toMatchObject({ apiKey: 'plain-in-the-database' })
        })

        it('is refused when it was written with the format of an older version', async () => {
            fakeMongo.collection(COLLECTION).docs.push({ _id: new ObjectId(), apiKey: 'ENC:v1:0a1b2c3d4e5f6a7b' })

            expect(await failure(repository().findAll({ scope }))).toBe(DecryptionFailure.LEGACY_FORMAT)
        })

        it('is refused when the value is not a text', async () => {
            fakeMongo.collection(COLLECTION).docs.push({ _id: new ObjectId(), apiKey: 12345 })

            expect(await failure(repository().findAll({ scope }))).toBe(DecryptionFailure.NOT_ENCRYPTED)
        })
    })

    describe('changing', () => {
        const seed = async () => (await repository().createOne({ scope, payload: { name: 'a', credentials: { token: 'old', kind: 'oauth' }, apiKey: 'old-key' } }))._id

        it('encrypts again a field that is patched by the id, and answers the document in plain text', async () => {
            const _id = await seed()
            const before = raw()[0].credentials.token

            const patched: any = await repository().patchOne({ scope, where: { _id } as any, set: { 'credentials.token': 'new' } })

            expect(patched.credentials.token).toBe('new')
            expect(raw()[0].credentials.token).not.toBe(before)
            expect(plainOf(raw()[0], 'credentials.token')).toBe('new')
            expect(raw()[0].credentials.kind).toBe('oauth')
        })

        it('finds the document first when the patch is by another filter, because the value is tied to its id', async () => {
            const _id = await seed()
            await repository().createOne({ scope, payload: { name: 'b', apiKey: 'other' } })

            await repository().patchOne({ scope, where: { name: 'a' } as any, set: { apiKey: 'new-key' } })

            expect(plainOf(raw().find(doc => String(doc._id) === String(_id))!, 'apiKey')).toBe('new-key')
            expect(plainOf(raw().find(doc => doc.name === 'b')!, 'apiKey')).toBe('other')
        })

        it('writes nothing and answers null when no document matches', async () => {
            await seed()

            expect(await repository().patchOne({ scope, where: { name: 'ghost' } as any, set: { apiKey: 'x' } })).toBeNull()
            expect(plainOf(raw()[0], 'apiKey')).toBe('old-key')
        })

        it('encrypts what is inside an object that is set as a whole', async () => {
            const _id = await seed()

            await repository().patchOne({ scope, where: { _id } as any, set: { credentials: { token: 'whole', kind: 'api' } } })

            expect(raw()[0].credentials.token).toMatch(/^ENC:v2:/)
            expect(plainOf(raw()[0], 'credentials.token')).toBe('whole')
            expect(raw()[0].credentials.kind).toBe('api')
        })

        it('does not touch the encrypted values when the patch is about other fields', async () => {
            const _id = await seed()
            const before = raw()[0].apiKey

            await repository().patchOne({ scope, where: { _id } as any, set: { name: 'renamed', 'credentials.kind': 'api' } })

            expect(raw()[0].apiKey).toBe(before)
            expect(raw()[0].name).toBe('renamed')
        })

        it('removes an encrypted field without trying to encrypt anything', async () => {
            const _id = await seed()

            await repository().patchOne({ scope, where: { _id } as any, set: { name: 'x' }, unset: { apiKey: '' } })

            expect(raw()[0].apiKey).toBeUndefined()
        })

        it('keeps the optimistic lock working with an encrypted field', async () => {
            const _id = await seed()
            await repository().patchOne({ scope, where: { _id } as any, set: { apiKey: 'v2' }, expectedVersion: 1 })

            await expect(repository().patchOne({ scope, where: { _id } as any, set: { apiKey: 'v3' }, expectedVersion: 1 })).rejects.toMatchObject({ statusCode: 409 })
            expect(plainOf(raw()[0], 'apiKey')).toBe('v2')
        })

        it('encrypts in updateOne, in claimOne and answers the before image in plain text', async () => {
            const _id = await seed()

            await repository().updateOne({ scope, where: { _id } as any, payload: { apiKey: 'by-update' } })
            expect(plainOf(raw()[0], 'apiKey')).toBe('by-update')

            const claimed: any = await repository().claimOne({ scope, where: { _id } as any, set: { apiKey: 'by-claim' } })
            expect(claimed.apiKey).toBe('by-update')
            expect(plainOf(raw()[0], 'apiKey')).toBe('by-claim')
        })

        it('keeps the values encrypted when the document is soft deleted, and still reads them when asked', async () => {
            const _id = await seed()

            await repository().softDeleteByPatch({ scope, where: { _id } as any, set: { deletedReason: 'gone' } })

            expect(raw()[0].apiKey).toMatch(/^ENC:v2:/)
            expect(await repository().findOne({ scope, where: { _id } as any })).toBeNull()
            expect((await repository().findOne({ scope, where: { _id } as any, options: { includeDeleted: true } }) as any).apiKey).toBe('old-key')
        })

        it.each([
            ['a field inside an encrypted one', { 'apiKey.inner': 'x' }],
            ['a value that is already encrypted', { apiKey: 'ENC:v2:1:AAAA' }],
            ['an empty text', { apiKey: '' }],
            ['an object', { apiKey: { a: 1 } }],
        ])('refuses to set %s', async (_name, set) => {
            const _id = await seed()

            await expect(repository().patchOne({ scope, where: { _id } as any, set })).rejects.toThrow()
            expect(plainOf(raw()[0], 'apiKey')).toBe('old-key')
        })

        it('refuses to change an encrypted field in many documents at once, and to leave it in a soft delete', async () => {
            await seed()

            await expect(repository().updateMany({ scope, where: {}, payload: { apiKey: 'x' } })).rejects.toThrow('each value is tied')
            await expect(repository().softDelete({ scope, where: { name: 'a' } as any, payload: { apiKey: 'x' } })).rejects.toThrow()
            expect(await repository().updateMany({ scope, where: {}, payload: { name: 'all' } })).toBe(1)
        })
    })

    describe('searching', () => {
        it.each([
            ['findOne', (r: MongoRepository<any>) => r.findOne({ scope, where: { apiKey: 'x' } })],
            ['findAll', (r: MongoRepository<any>) => r.findAll({ scope, where: { 'credentials.token': 'x' } })],
            ['findMany', (r: MongoRepository<any>) => r.findMany({ scope, where: { apiKey: 'x' } })],
            ['findManyPaginated', (r: MongoRepository<any>) => r.findManyPaginated({ scope, where: { apiKey: 'x' } })],
            ['count', (r: MongoRepository<any>) => r.count({ scope, where: { apiKey: 'x' } })],
            ['deleteOne', (r: MongoRepository<any>) => r.deleteOne({ scope, where: { apiKey: 'x' } })],
            ['deleteMany', (r: MongoRepository<any>) => r.deleteMany({ scope, where: { apiKey: 'x' } })],
            ['updateMany', (r: MongoRepository<any>) => r.updateMany({ scope, where: { apiKey: 'x' }, payload: { name: 'n' } })],
            ['inside an $or', (r: MongoRepository<any>) => r.findAll({ scope, where: { $or: [{ name: 'a' }, { apiKey: 'x' }] } as any })],
            ['distinct', (r: MongoRepository<any>) => r.distinct('apiKey', {}, scope)],
        ])('refuses to look for a value by an encrypted field: %s', async (_name, run) => {
            await expect(run(repository())).rejects.toThrow('encrypted')
        })

        it('refuses a projection without the id, which would make a document impossible to decrypt, and accepts the others', async () => {
            await repository().createOne({ scope, payload: { name: 'a', apiKey: 'k', credentials: { token: 't', kind: 'oauth' } } })

            await expect(repository().findAll({ scope, select: { _id: 0, apiKey: 1 } as any })).rejects.toThrow('_id')
            expect(((await repository().findAll({ scope, select: { name: 1 } as any }))[0])).toEqual({ _id: raw()[0]._id, name: 'a' })
            expect(((await repository().findAll({ scope, select: { apiKey: 1 } as any }))[0])).toMatchObject({ apiKey: 'k' })
            expect(((await repository().findAll({ scope, select: { credentials: 0, apiKey: 0 } as any }))[0])).toMatchObject({ name: 'a' })
        })

        it('works with the filters on other fields, and with a repository that has no encrypted fields', async () => {
            await repository().createOne({ scope, payload: { name: 'a', apiKey: 'k' } })

            expect(await repository().count({ scope, where: { name: 'a' } })).toBe(1)
            expect((await new MongoRepository<any>({ collection: COLLECTION, scoped: true }).findAll({ scope, where: { apiKey: 'x' } }))).toEqual([])
        })
    })

    describe('declaring', () => {
        it('refuses a field that holds another encrypted field', () => {
            expect(() => new MongoRepository<any>({ collection: COLLECTION, encrypted: ['credentials', 'credentials.token'] })).toThrow('contains another encrypted field')
        })
    })
})

describe('the integrations', () => {
    const organizationId = new ObjectId().toHexString()
    const actor = Actor.fromClaims({ userId: new ObjectId().toHexString() }).withOrganization(organizationId, OrgRole.OWNER)

    beforeEach(() => {
        fakeMongo.reset()
        eventBus.clear()
        resetConfig()
    })

    it('keep the refresh token and the api key encrypted in the database, and never in the lists', async () => {
        const { id } = await createIntegration({ actor, payload: { service: 'gmail', externalAccountId: 'g-1', handle: 'a@gmail.com', credentials: { type: 'api_key', refreshToken: 'refresh-1', apiKey: 'api-1' } } as any })

        const [doc] = fakeMongo.collection('integrations').docs
        expect(doc.credentials.refreshToken).toMatch(/^ENC:v2:/)
        expect(doc.credentials.apiKey).toMatch(/^ENC:v2:/)
        expect(JSON.stringify(doc)).not.toContain('refresh-1')
        expect(JSON.stringify(doc)).not.toContain('api-1')
        expect(JSON.stringify(await getIntegration({ actor, id }))).not.toMatch(/refresh-1|api-1|ENC:/)
        expect(JSON.stringify(await listIntegrations({ actor }))).not.toMatch(/refresh-1|api-1|ENC:/)
        expect((await new IntegrationRepository().findById(id, Scope.system('test')))?.credentials).toMatchObject({ refreshToken: 'refresh-1', apiKey: 'api-1' })
    })

    it('encrypt the new api key when it is changed, tied to the same integration', async () => {
        const { id } = await createIntegration({ actor, payload: { service: 'gmail', externalAccountId: 'g-1', handle: 'a@gmail.com', credentials: { apiKey: 'api-1' } } as any })

        await updateIntegration({ actor, id, payload: { credentials: { apiKey: 'api-2' } } as any })

        const [doc] = fakeMongo.collection('integrations').docs
        expect(decrypt(doc.credentials.apiKey, { purpose: CipherPurpose.DATA, context: dataContext('integrations', doc._id, 'credentials.apiKey') })).toBe('api-2')
    })
})

describe('re-encrypting', () => {
    const KEY_2 = generateEncryptionKey()

    const seed = async (count = 3) => {
        for (let index = 0; index < count; index++) await repository().createOne({ scope, payload: { name: `n${index}`, apiKey: `key-${index}`, credentials: { token: `token-${index}` } } })
    }

    const db = () => ({ collection: (name: string) => fakeMongo.collection(name) }) as any

    beforeEach(() => {
        fakeMongo.reset()
        resetConfig()
    })

    afterAll(() => resetConfig())

    it('does nothing by default, but says what it would do', async () => {
        await seed()
        const before = JSON.stringify(raw())
        configure({ encryptionKeys: { 2: KEY_2 } })

        const report = await reencrypt({ db: db(), collection: COLLECTION, paths: ['apiKey', 'credentials.token'] })

        expect(report).toMatchObject({ dryRun: true, scanned: 3, changed: 3, skipped: 0, conflicts: 0, failed: [] })
        expect(JSON.stringify(raw())).toBe(before)
    })

    it('moves every value to the current key, which still opens in the repository', async () => {
        await seed()
        configure({ encryptionKeys: { 2: KEY_2 } })

        const report = await reencrypt({ db: db(), collection: COLLECTION, paths: ['apiKey', 'credentials.token'], dryRun: false })

        expect(report).toMatchObject({ dryRun: false, scanned: 3, changed: 3, failed: [] })
        expect(raw().every(doc => keyIdOf(doc.apiKey) === '2' && keyIdOf(doc.credentials.token) === '2')).toBe(true)
        expect((await repository().findAll({ scope })).map((doc: any) => doc.apiKey).sort()).toEqual(['key-0', 'key-1', 'key-2'])

        configure({ encryptionKeys: { 2: KEY_2 }, currentEncryptionKey: '2' })
        expect(await reencrypt({ db: db(), collection: COLLECTION, paths: ['apiKey', 'credentials.token'], dryRun: false })).toMatchObject({ scanned: 3, changed: 0, skipped: 3 })
    })

    it('works in several batches, and only on the documents of the filter', async () => {
        await seed(5)
        configure({ encryptionKeys: { 2: KEY_2 } })

        const report = await reencrypt({ db: db(), collection: COLLECTION, paths: ['apiKey'], dryRun: false, batchSize: 2, filter: { name: { $in: ['n0', 'n1', 'n2', 'n3'] } } })

        expect(report).toMatchObject({ scanned: 4, changed: 4 })
        expect(raw().filter(doc => keyIdOf(doc.apiKey) === '2')).toHaveLength(4)
        expect(raw().filter(doc => keyIdOf(doc.apiKey) === '1')).toHaveLength(1)
    })

    it('does not write over a value that changed while it was working', async () => {
        await seed(2)
        configure({ encryptionKeys: { 2: KEY_2 } })
        let touched = false
        const decryptAndChange = (value: string, document: Record<string, any>) => {
            const plain = decrypt(value, { purpose: CipherPurpose.DATA, context: dataContext(COLLECTION, document._id, 'apiKey') })
            if (!touched) {
                touched = true
                fakeMongo.collection(COLLECTION).docs.find(doc => String(doc._id) === String(document._id))!.apiKey = encrypt('changed-meanwhile', { purpose: CipherPurpose.DATA, context: dataContext(COLLECTION, document._id, 'apiKey') })
            }

            return plain
        }

        const report = await reencrypt({ db: db(), collection: COLLECTION, paths: ['apiKey'], dryRun: false, decrypt: decryptAndChange })

        expect(report).toMatchObject({ changed: 1, conflicts: 1 })
        expect(plainOf(raw()[0], 'apiKey')).toBe('changed-meanwhile')
        expect(plainOf(raw()[1], 'apiKey')).toBe('key-1')
        expect(keyIdOf(raw()[1].apiKey)).toBe('2')
    })

    it('migrates values of another format with the function that the caller gives, tied to the new context', async () => {
        const _id = new ObjectId()
        fakeMongo.collection(COLLECTION).docs.push({ _id, apiKey: 'ENC:0a1b2c3d4e5f', credentials: { token: 'ENC:v1:00ff' } })

        const report = await reencrypt({ db: db(), collection: COLLECTION, paths: ['apiKey', 'credentials.token'], dryRun: false, decrypt: (value, document) => `legacy-of-${String(document._id)}-${value.length}` })

        expect(report).toMatchObject({ changed: 1, failed: [] })
        expect(plainOf(raw()[0], 'apiKey')).toBe(`legacy-of-${String(_id)}-16`)
        expect((await repository().findAll({ scope }))).toHaveLength(1)
    })

    it('reports what it could not open and goes on with the rest, without touching it', async () => {
        await seed(3)
        raw()[1].apiKey = 'plain-text'
        configure({ encryptionKeys: { 2: KEY_2 } })

        const report = await reencrypt({ db: db(), collection: COLLECTION, paths: ['apiKey'], dryRun: false })

        expect(report.changed).toBe(2)
        expect(report.failed).toEqual([{ id: String(raw()[1]._id), path: 'apiKey', reason: DecryptionFailure.NOT_ENCRYPTED }])
        expect(raw()[1].apiKey).toBe('plain-text')
    })

    it('skips the documents that do not have the fields', async () => {
        await repository().createOne({ scope, payload: { name: 'plain' } })

        expect(await reencrypt({ db: db(), collection: COLLECTION, paths: ['apiKey'], dryRun: false })).toMatchObject({ scanned: 1, changed: 0, skipped: 1 })
    })

    it('writes in the prefixed collection when the solution has a prefix', async () => {
        configure({ collectionPrefix: 'ol_', encryptionKeys: { 2: KEY_2 } })
        fakeMongo.collection('ol_integrations').docs.push({ _id: new ObjectId() })

        expect(await reencrypt({ db: db(), collection: 'integrations', paths: ['credentials.refreshToken'], dryRun: false })).toMatchObject({ scanned: 1, skipped: 1 })
    })
})
