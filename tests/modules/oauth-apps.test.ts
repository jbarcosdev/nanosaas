import { ObjectId } from 'mongodb'
import { Actor } from '@common/base/actor'
import { configure, resetConfig } from '@common/config'
import { OrgRole } from '@common/db'
import { OAuthPurpose, OAuthState } from '@modules/oauth/entities'
import { AuthorizationState, OAuthStateStore } from '@modules/oauth/helpers/authorization-state'
import { GenericOAuthProvider, OAuthProviderRegistry } from '@modules/oauth/providers'
import { OAuthPurposeRegistry } from '@modules/oauth/purposes'
import { CompleteAuthorizationUseCase } from '@modules/oauth/use-cases/complete-authorization.use-case'
import { StartAuthorizationUseCase } from '@modules/oauth/use-cases/start-authorization.use-case'
import { fakeMongo } from '../support/fake-mongo-client'

jest.mock('@common/db', () => jest.requireActual('@common/db'))
jest.mock('@common/db/mongo-db.client', () => ({
    MongoClient: class {},
    getMongoDBClient: () => require('../support/fake-mongo-client').fakeMongo,
}))

class MemoryStateStore implements OAuthStateStore {
    items = new Map<string, OAuthState>()

    async save (id: string, state: OAuthState) { this.items.set(id, state) }
    async take (id: string) {
        const state = this.items.get(id)
        this.items.delete(id)
        return state
    }
}

const appSettings = (clientId: string) => ({
    provider: 'slack',
    authorizationEndpoint: 'https://slack.test/authorize',
    tokenEndpoint: 'https://slack.test/token',
    userInfoEndpoint: 'https://slack.test/userinfo',
    clientId,
    clientSecret: `secret-${clientId}`,
    services: { slack: { scopes: ['chat:write'], required: ['chat:write'] } },
})

describe('an authorization of an app', () => {
    const actor = Actor.fromClaims({ userId: new ObjectId().toHexString() }).withOrganization(new ObjectId().toHexString(), OrgRole.OWNER)
    const asked: Array<[string, string | undefined]> = []

    const setup = () => {
        const store = new MemoryStateStore()
        const providers = new OAuthProviderRegistry()
        providers.setSource({
            find: async (provider, appId) => {
                asked.push([provider, appId])

                return provider === 'slack' && appId ? new GenericOAuthProvider(appSettings(`client-${appId}`)) : undefined
            },
        })
        const prepared: unknown[] = []
        const purposes = new OAuthPurposeRegistry()
        purposes.register({
            purpose: OAuthPurpose.INTEGRATION,
            requiresUser: false,
            prepare: async request => {
                prepared.push(request.appId)

                return {}
            },
            complete: async ({ state }) => `https://app/ok?app=${state.appId}`,
            failure: () => 'https://app/error',
        })
        const state = new AuthorizationState(store)

        return { store, prepared, start: new StartAuthorizationUseCase(state, providers, purposes), complete: new CompleteAuthorizationUseCase(state, providers, purposes) }
    }

    beforeEach(() => {
        fakeMongo.reset()
        asked.length = 0
        configure({ apiBaseUrl: 'https://api.example.com' })
    })

    afterEach(() => resetConfig())

    it('starts with the client of the app, remembers it in the state and tells the purpose', async () => {
        const { start, store, prepared } = setup()

        const { authorizationUrl } = await start.execute({ provider: 'slack', payload: { purpose: OAuthPurpose.INTEGRATION, service: 'slack', appId: 'conauto' }, actor })

        expect(new URL(authorizationUrl).searchParams.get('client_id')).toBe('client-conauto')
        expect([...store.items.values()][0]).toMatchObject({ provider: 'slack', service: 'slack', appId: 'conauto' })
        expect(prepared).toEqual(['conauto'])
        expect(asked).toEqual([['slack', 'conauto']])
    })

    it('refuses a provider that only exists for an app when no app is asked', async () => {
        const { start } = setup()

        await expect(start.execute({ provider: 'slack', payload: { purpose: OAuthPurpose.INTEGRATION, service: 'slack' }, actor })).rejects.toMatchObject({ statusCode: 400 })
    })

    it('completes with the provider of the app that the state remembers', async () => {
        const { start, complete, store } = setup()
        await start.execute({ provider: 'slack', payload: { purpose: OAuthPurpose.INTEGRATION, service: 'slack', appId: 'ecuaquimica' }, actor })
        const [id] = [...store.items.keys()]
        asked.length = 0

        jest.spyOn(global, 'fetch').mockImplementation(async (url: any) => new Response(JSON.stringify(String(url).includes('userinfo') ? { sub: 'u-1', email: 'ana@ecuaquimica.com' } : { access_token: 'a', refresh_token: 'r', scope: 'chat:write' }), { status: 200 }))

        await expect(complete.execute({ provider: 'slack', code: 'c', state: id })).resolves.toBe('https://app/ok?app=ecuaquimica')
        expect(asked).toEqual([['slack', 'ecuaquimica']])
        jest.restoreAllMocks()
    })
})
