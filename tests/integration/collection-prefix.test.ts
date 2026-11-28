import { CurrentUser } from '@common/base/current-user'
import { configure, getCollectionPrefix, resetConfig } from '@common/config'
import { Collection, collectionName, ensureIndexes, MongoRepository, Scope } from '@common/db'
import { eventBus } from '@common/events'
import { Actor } from '@common/base/actor'
import { getContextConfigs, runWithConfigs } from '@common/utils/config-context'
import { login, register } from '@modules/authentication'
import { saveSubscription } from '@modules/billing'
import { trackActivityStrict } from '@modules/activities'
import { createOrganization, listOrganizations } from '@modules/organizations'
import { USER_INDEXES } from '@modules/users'
import { fakeMongo } from '../support/fake-mongo-client'

jest.mock('@common/db', () => jest.requireActual('@common/db'))
jest.mock('@common/db/mongo-db.client', () => ({
    MongoClient: class {},
    getMongoDBClient: () => require('../support/fake-mongo-client').fakeMongo,
}))

const PASSWORD = 'a-real-password'

const useAccount = async () => {
    const session = await register({ payload: { email: 'ana@mail.com', password: PASSWORD, firstName: 'Ana' }, ipAddress: '1.1.1.1', rateLimit: true })
    const [organization] = await listOrganizations({ actor: Actor.fromClaims({ userId: String(session.user._id) }) })
    const actor = Actor.fromClaims({ userId: String(session.user._id) }).withOrganization(organization._id, 'owner' as any)

    await createOrganization({ actor, payload: { name: 'Mesa' } })
    await saveSubscription({ actor, payload: { externalId: 's-1', status: 'active', platform: 'polar' } as any })
    await trackActivityStrict({ actor, payload: { type: 'page_view' } })
    await login({ payload: { email: 'ana@mail.com', password: PASSWORD }, ipAddress: '1.1.1.1', rateLimit: true })

    return session
}

const STANDARD = Object.values(Collection)

describe('collection prefix', () => {
    beforeEach(() => {
        fakeMongo.reset()
        eventBus.clear()
        resetConfig()
    })

    afterAll(() => resetConfig())

    it('is empty by default, so every collection has its standard name', async () => {
        await useAccount()

        expect(getCollectionPrefix()).toBe('')
        expect(fakeMongo.names().every(name => STANDARD.includes(name as Collection))).toBe(true)
        expect(fakeMongo.names()).toEqual(expect.arrayContaining(['users', 'organizations', 'memberships', 'subscriptions', 'billing_accounts', 'activities', 'refresh_tokens', 'rate_limits']))
    })

    it('puts the prefix on every collection of the package, and on nothing else', async () => {
        configure({ collectionPrefix: 'ol_' })

        await useAccount()

        const names = fakeMongo.names()
        expect(names.length).toBeGreaterThan(6)
        expect(names.every(name => name.startsWith('ol_') && STANDARD.includes(name.slice(3) as Collection))).toBe(true)
        expect(fakeMongo.collection('users').docs).toHaveLength(0)
        expect(fakeMongo.collection('ol_users').docs).toHaveLength(1)
    })

    it('does not touch the collections of the app that use the same repository', async () => {
        configure({ collectionPrefix: 'ol_' })
        const own = new MongoRepository<any>({ collection: 'ledgers', scoped: true })

        await own.createOne({ scope: Scope.system('test'), payload: { name: 'cash' } })

        expect(fakeMongo.names()).toEqual(['ledgers'])
    })

    it('is applied to the names of the indexes when they are created, which are written with the standard names', async () => {
        configure({ collectionPrefix: 'ol_' })
        const createIndexes = jest.fn(async () => [])
        const db = { collection: jest.fn(() => ({ createIndexes })) } as any

        await ensureIndexes(db, USER_INDEXES)

        expect(db.collection).toHaveBeenCalledWith('ol_users')
        expect(USER_INDEXES[0].collection).toBe('users')
    })

    it('is used also to load the user of the old CurrentUser', async () => {
        configure({ collectionPrefix: 'ol_' })
        const { insertedId } = await fakeMongo.collection('ol_users').insertOne({ email: 'ana@mail.com' })

        expect((await CurrentUser.asyncFromDB(insertedId.toHexString()))?.email).toBe('ana@mail.com')
    })

    it('is read from the variables of the solution, and a tenant can have its own', () => {
        const environment = { OPENLOOPS_COLLECTION_PREFIX: 'ol_' }
        jest.spyOn(require('@common/utils/secret-manager').secretManager, 'get').mockImplementation(((key: string) => { const context = getContextConfigs(); return context ? context[key] ?? '' : environment[key as keyof typeof environment] ?? '' }) as any)
        configure({ appName: 'openloops' })

        expect(collectionName(Collection.USERS)).toBe('ol_users')
        expect(runWithConfigs({ OPENLOOPS_COLLECTION_PREFIX: 'agent_' }, () => collectionName(Collection.USERS))).toBe('agent_users')
    })

    it.each(['ol-', 'ol.', 'ol$', 'a b', 'ñ'])('refuses the prefix %s, which would make an invalid name', prefix => {
        configure({ collectionPrefix: prefix })

        expect(() => collectionName(Collection.USERS)).toThrow('collection prefix')
    })
})
