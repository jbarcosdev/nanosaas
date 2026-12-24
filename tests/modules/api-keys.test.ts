import { ObjectId } from 'mongodb'
import { configure, resetConfig } from '@common/config'
import { Scope } from '@common/db'
import { ErrorMessage, HttpError, HttpStatus } from '@common/error'
import { BaseController, HttpRequest, Route, json, setApiKeyAccess } from '@common/http'
import { ApiKeyStatus, apiKeyPurposes, isApiKey, issueApiKey, listApiKeys, revokeApiKey, revokeApiKeys, verifyApiKey } from '@modules/api-keys'
import { actorFor } from '../support/actors'
import { fakeMongo } from '../support/fake-mongo-client'

jest.mock('@common/utils/secret-manager', () => ({ secretManager: { get: (name: string): string => name.includes('JWT') ? 'test-secret' : '' } }))
jest.mock('@common/db', () => jest.requireActual('@common/db'))
jest.mock('@common/db/mongo-db.client', () => ({
    MongoClient: class {},
    getMongoDBClient: () => require('../support/fake-mongo-client').fakeMongo,
}))

const apiKeys = () => fakeMongo.collection('api_keys')
const userId = new ObjectId()
const actor = actorFor({ _id: userId })
const other = actorFor({ _id: new ObjectId() })

const catchError = async (promise: Promise<unknown>): Promise<any> => {
    try {
        await promise
    } catch (error) {
        return error
    }
}

const issue = (name = 'Claude Code') => issueApiKey({ actor, payload: { name } })

class WhoController extends BaseController {
    protected routes: Record<string, Route> = {
        'GET /who': { handler: async ({ actor }) => json(HttpStatus.OK, { userId: actor!.userId }) },
    }
}

const who = (key: string) => new WhoController().handle({ routeKey: 'GET /who', headers: { authorization: `Bearer ${key}` }, body: {}, params: {}, query: {} } as unknown as HttpRequest)

describe('api keys', () => {
    beforeEach(() => {
        fakeMongo.reset()
        resetConfig()
        configure({ appName: 'My App' })
        apiKeyPurposes.register({ purpose: 'api' })
        fakeMongo.collection('users').docs.push({ _id: userId, email: 'ana@mail.com', deletedAt: null, archivedAt: null })
    })

    it('carries the brand of the app and is only stored hashed', async () => {
        const issued = await issue()

        expect(issued.key).toMatch(/^my_app_[\w-]{43}$/)
        expect(issued.hint).toBe(`my_app_...${issued.key.slice(-4)}`)
        expect(isApiKey(issued.key)).toBe(true)
        expect(isApiKey('eyJhbGciOiJIUzI1NiJ9.x.y')).toBe(false)
        expect(JSON.stringify(apiKeys().docs)).not.toContain(issued.key)
    })

    it('takes the prefix that the app configures', async () => {
        configure({ apiKeyPrefix: 'ol' })

        expect((await issue()).key.startsWith('ol_')).toBe(true)
    })

    it('authenticates its owner and records the last use', async () => {
        const issued = await issue()

        expect(await verifyApiKey({ key: issued.key })).toMatchObject({ id: issued.id, userId: String(userId), purpose: 'api', name: 'Claude Code' })
        expect(apiKeys().docs[0].lastUsedAt).toBeInstanceOf(Date)
    })

    it('refuses an unknown, revoked, expired or other purpose key and a disabled owner', async () => {
        const refused = async (key: string, purpose?: string) => expect((await catchError(verifyApiKey({ key, purpose }))).errorMessage).toBe(ErrorMessage.INVALID_TOKEN)

        await refused('my_app_unknown')

        apiKeyPurposes.register({ purpose: 'events' })
        const issued = await issue()
        await refused(issued.key, 'events')

        apiKeys().docs[0].expiresAt = new Date(Date.now() - 1000)
        await refused(issued.key)

        const revoked = await issue()
        await revokeApiKey({ actor, id: revoked.id })
        await refused(revoked.key)

        const kept = await issue()
        fakeMongo.collection('users').docs[0].disabledAt = new Date()
        await refused(kept.key)
    })

    it('lists only the keys of the person, without secrets, and only they can revoke them', async () => {
        const issued = await issue()

        const list = await listApiKeys({ actor })
        expect(list).toHaveLength(1)
        expect(JSON.stringify(list)).not.toContain('keyHash')
        expect(await listApiKeys({ actor: other })).toHaveLength(0)
        expect((await catchError(revokeApiKey({ actor: other, id: issued.id }))).statusCode).toBe(HttpStatus.NOT_FOUND)
    })

    it('asks the app if the person can have and use one', async () => {
        const issued = await issue()
        apiKeyPurposes.register({
            purpose: 'api',
            assertAllowed: () => { throw new HttpError({ statusCode: HttpStatus.PAYMENT_REQUIRED, errorMessage: ErrorMessage.NEED_TO_UPGRADE_SUBSCRIPTION }) },
        })

        expect((await catchError(issue())).statusCode).toBe(HttpStatus.PAYMENT_REQUIRED)
        expect((await catchError(verifyApiKey({ key: issued.key }))).statusCode).toBe(HttpStatus.PAYMENT_REQUIRED)
    })

    it('limits the usable keys of a purpose', async () => {
        apiKeyPurposes.register({ purpose: 'api', maxActive: 1 })
        const first = await issue()

        expect((await catchError(issue())).errorMessage).toBe(ErrorMessage.API_KEY_LIMIT_REACHED)

        await revokeApiKey({ actor, id: first.id })
        expect((await issue()).key).toBeDefined()
    })

    it('rejects a missing name and a past expiration', async () => {
        expect((await catchError(issueApiKey({ actor, payload: {} }))).errorMessage).toBe(ErrorMessage.MISSING_FIELDS)
        expect((await catchError(issueApiKey({ actor, payload: { name: 'a', expiresAt: new Date(Date.now() - 1000) } }))).errorMessage).toBe(ErrorMessage.INVALID_EXPIRATION)
    })

    it('revokes at once the keys bound to a resource', async () => {
        const bound = await issueApiKey({ actor, payload: { name: 'hook' }, resourceId: 'automation-1' })
        const free = await issue()

        expect(await revokeApiKeys({ scope: Scope.system('the automation was deleted'), resourceId: 'automation-1' })).toEqual({ revoked: 1 })
        expect((await catchError(verifyApiKey({ key: bound.key }))).errorMessage).toBe(ErrorMessage.INVALID_TOKEN)
        expect((await verifyApiKey({ key: free.key })).userId).toBe(String(userId))
        expect((await catchError(revokeApiKeys({ scope: Scope.system('everything') }))).statusCode).toBe(HttpStatus.BAD_REQUEST)
    })

    it('lists every key with its status and filters by it', async () => {
        const active = await issue('Active')
        const expired = await issue('Expired')
        const revoked = await issue('Revoked')
        apiKeys().docs.find(doc => doc.name === 'Expired')!.expiresAt = new Date(Date.now() - 1000)
        await revokeApiKey({ actor, id: revoked.id })

        const all = await listApiKeys({ actor })

        expect(Object.fromEntries(all.map(key => [key.id, key.status]))).toEqual({ [active.id]: ApiKeyStatus.ACTIVE, [expired.id]: ApiKeyStatus.EXPIRED, [revoked.id]: ApiKeyStatus.REVOKED })
        expect(all.find(key => key.id === revoked.id)!.revokedAt).toBeInstanceOf(Date)
        expect((await listApiKeys({ actor, statuses: [ApiKeyStatus.REVOKED] })).map(key => key.id)).toEqual([revoked.id])
        expect((await listApiKeys({ actor, statuses: [ApiKeyStatus.ACTIVE, ApiKeyStatus.EXPIRED] })).map(key => key.name).sort()).toEqual(['Active', 'Expired'])
        expect(await listApiKeys({ actor: other })).toEqual([])
    })
    describe('in BaseController', () => {
        afterEach(() => setApiKeyAccess(undefined))

        it('are rejected unless the app accepts them', async () => {
            const { key } = await issue()

            expect((await who(key)).statusCode).toBe(HttpStatus.UNAUTHORIZED)

            setApiKeyAccess({ allows: () => false })

            expect((await who(key)).statusCode).toBe(HttpStatus.UNAUTHORIZED)
        })

        it('never accept a key bound to a resource', async () => {
            const { key } = await issueApiKey({ actor, payload: { name: 'Trigger of one job' }, resourceId: 'job-1' })
            setApiKeyAccess({ allows: () => true })

            expect((await who(key)).statusCode).toBe(HttpStatus.UNAUTHORIZED)
        })

        it('are rejected when the answer of the app is not exactly true', async () => {
            const { key } = await issue()
            setApiKeyAccess({ allows: (async () => false) as unknown as () => boolean })

            expect((await who(key)).statusCode).toBe(HttpStatus.UNAUTHORIZED)
        })

        it('stop working when they expire or their owner is disabled', async () => {
            const { key } = await issue()
            setApiKeyAccess({ allows: () => true })
            const owner = fakeMongo.collection('users').docs[0]
            owner.disabledAt = new Date()

            expect((await who(key)).statusCode).toBe(HttpStatus.UNAUTHORIZED)

            delete owner.disabledAt
            apiKeys().docs[0].expiresAt = new Date(Date.now() - 1000)

            expect((await who(key)).statusCode).toBe(HttpStatus.UNAUTHORIZED)
        })

        it('act as their owner in the requests the app allows', async () => {
            const { key, id } = await issue()
            setApiKeyAccess({ allows: () => true })

            const response = await who(key)

            expect(response.statusCode).toBe(HttpStatus.OK)
            expect(JSON.parse(response.body!)).toEqual({ userId: String(userId) })

            await revokeApiKey({ actor, id })

            expect((await who(key)).statusCode).toBe(HttpStatus.UNAUTHORIZED)
        })
    })
})
