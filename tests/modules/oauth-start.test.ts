import { ObjectId } from 'mongodb'
import { Actor } from '@common/base/actor'
import { configure, resetConfig } from '@common/config'
import { OrgRole } from '@common/db'
import { ErrorMessage } from '@common/error'
import { OAuthState, OAuthPurpose } from '@modules/oauth/entities'
import { AuthorizationState, OAuthStateStore } from '@modules/oauth/helpers/authorization-state'
import { createCodeChallenge } from '@modules/oauth/helpers/pkce'
import { GoogleOAuthProvider, OAuthProviderRegistry } from '@modules/oauth/providers'
import { OAuthPurposeRegistry, OAuthPurposeHandler } from '@modules/oauth/purposes'
import { CompleteAuthorizationUseCase } from '@modules/oauth/use-cases/complete-authorization.use-case'
import { StartAuthorizationUseCase } from '@modules/oauth/use-cases/start-authorization.use-case'
import { completeAuthorization } from '@modules/oauth'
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

const purpose = (extra: Partial<OAuthPurposeHandler> = {}): OAuthPurposeHandler => ({
    purpose: OAuthPurpose.INTEGRATION,
    requiresUser: true,
    prepare: async () => ({ loginHint: 'ana@gmail.com' }),
    complete: async () => 'https://app/ok',
    failure: ({ failure }) => `https://app/error?message=${failure}`,
    ...extra,
})

const setup = (handler = purpose()) => {
    const store = new MemoryStateStore()
    const providers = new OAuthProviderRegistry()
    providers.register(new GoogleOAuthProvider({ clientId: 'client-1', clientSecret: 'secret' }))
    const purposes = new OAuthPurposeRegistry()
    purposes.register(handler)
    const state = new AuthorizationState(store)

    return { store, start: new StartAuthorizationUseCase(state, providers, purposes), complete: new CompleteAuthorizationUseCase(state, providers, purposes), providers, purposes }
}

const actor = Actor.fromClaims({ userId: new ObjectId().toHexString() }).withOrganization(new ObjectId().toHexString(), OrgRole.OWNER)
const payload = { purpose: OAuthPurpose.INTEGRATION, service: 'gmail' }

describe('start an authorization', () => {
    beforeEach(() => configure({ apiBaseUrl: 'https://api.example.com' }))

    afterEach(() => resetConfig())

    it('builds the url of the provider with the state, the PKCE challenge, the callback and the hint of the purpose', async () => {
        const { start, store } = setup()

        const { authorizationUrl } = await start.execute({ provider: 'google', payload, actor })
        const url = new URL(authorizationUrl)
        const [id, saved] = [...store.items.entries()][0]

        expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth')
        expect(url.searchParams.get('state')).toBe(id)
        expect(url.searchParams.get('redirect_uri')).toBe('https://api.example.com/oauth/google/callback')
        expect(url.searchParams.get('login_hint')).toBe('ana@gmail.com')
        expect(url.searchParams.get('client_id')).toBe('client-1')
        expect(url.searchParams.get('code_challenge')).toBe(createCodeChallenge(saved.codeVerifier))
        expect(saved).toMatchObject({ provider: 'google', purpose: 'integration', service: 'gmail', userId: actor.userId, organizationId: actor.activeOrganizationId, redirectUri: 'https://api.example.com/oauth/google/callback' })
    })

    it('gives every authorization its own state and verifier', async () => {
        const { start, store } = setup()

        await start.execute({ provider: 'google', payload, actor })
        await start.execute({ provider: 'google', payload, actor })

        const [first, second] = [...store.items.entries()]
        expect(first[0]).not.toBe(second[0])
        expect(first[1].codeVerifier).not.toBe(second[1].codeVerifier)
    })

    it.each([
        ['an unknown provider', { provider: 'myspace', payload }, ErrorMessage.INVALID_PROVIDER],
        ['no provider', { payload }, ErrorMessage.INVALID_PROVIDER],
        ['a service that the provider does not have', { provider: 'google', payload: { ...payload, service: 'outlook' } }, ErrorMessage.SERVICE_NOT_AVAILABLE],
        ['no service', { provider: 'google', payload: { purpose: OAuthPurpose.INTEGRATION } }, ErrorMessage.SERVICE_NOT_AVAILABLE],
        ['a purpose nobody registered', { provider: 'google', payload: { ...payload, purpose: 'teleport' } }, ErrorMessage.PURPOSE_NOT_AVAILABLE],
        ['a return path that leaves the app', { provider: 'google', payload: { ...payload, returnPath: '//evil.com' } }, ErrorMessage.INVALID_RETURN_PATH],
        ['a return path with a scheme', { provider: 'google', payload: { ...payload, returnPath: 'https://evil.com' } }, ErrorMessage.INVALID_RETURN_PATH],
    ])('answers 400 for %s', async (_name, params, message) => {
        const { start, store } = setup()

        await expect(start.execute({ ...params, actor } as any)).rejects.toMatchObject({ statusCode: 400, errorMessage: message })
        expect(store.items.size).toBe(0)
    })

    it('answers 401 when the purpose needs a user and there is none, and accepts a return path inside the app', async () => {
        const { start } = setup()

        await expect(start.execute({ provider: 'google', payload })).rejects.toMatchObject({ statusCode: 401 })
        await expect(start.execute({ provider: 'google', payload: { ...payload, returnPath: '/app/settings/integrations' }, actor })).resolves.toBeDefined()
    })

    it('does not need a user for a purpose that does not require one', async () => {
        const { start, store } = setup(purpose({ requiresUser: false }))

        await expect(start.execute({ provider: 'google', payload })).resolves.toBeDefined()
        expect([...store.items.values()][0].userId).toBeUndefined()
    })
})

describe('complete an authorization', () => {
    beforeEach(() => configure({ apiBaseUrl: 'https://api.example.com' }))

    afterEach(() => resetConfig())

    const exchange = (result: Record<string, unknown> = {}) => ({ provider: 'google', supports: () => true, missingScopes: () => [], exchangeCode: jest.fn(async () => ({ accountId: 'g-1', handle: 'ana@gmail.com', accessToken: 'a', refreshToken: 'r', scopes: ['gmail'], ...result })) })

    const begin = async (flow: ReturnType<typeof setup>, userId?: string) => {
        const id = await new AuthorizationState((flow as any).store).create({ provider: 'google', purpose: 'integration', service: 'gmail', userId, redirectUri: 'x', codeVerifier: 'v' })

        return id
    }

    it('lets a state be used once, only by its provider, and refuses what it does not know', async () => {
        const flow = setup(purpose({ requiresUser: false }))
        flow.providers.register(exchange() as any)
        const id = await begin(flow)

        await expect(flow.complete.execute({ provider: 'google', code: 'c', state: id })).resolves.toBe('https://app/ok')
        await expect(flow.complete.execute({ provider: 'google', code: 'c', state: id })).rejects.toMatchObject({ statusCode: 400, errorMessage: ErrorMessage.INVALID_TOKEN })
        await expect(flow.complete.execute({ provider: 'google', code: 'c', state: 'oauth_unknown' })).rejects.toMatchObject({ statusCode: 400 })
        await expect(flow.complete.execute({ provider: 'google', code: 'c' })).rejects.toMatchObject({ statusCode: 400 })
        await expect(flow.complete.execute({ provider: 'myspace', code: 'c', state: id })).rejects.toMatchObject({ statusCode: 404 })
    })

    it.each([
        ['the user said no', { error: 'access_denied', code: undefined }, 'access_denied'],
        ['the provider failed', { error: 'server_error', code: undefined }, 'auth_error'],
        ['there is no code', { code: undefined }, 'auth_error'],
    ])('redirects with the failure when %s', async (_name, query, message) => {
        const flow = setup(purpose({ requiresUser: false }))
        flow.providers.register(exchange() as any)

        const url = await flow.complete.execute({ provider: 'google', state: await begin(flow), ...query })

        expect(url).toBe(`https://app/error?message=${message}`)
    })

    it.each([
        ['without a refresh token and a token that expires', { refreshToken: undefined, expiresAt: new Date() }, 'auth_error'],
        ['without an account', { accountId: '' }, 'auth_error'],
        ['without an access token', { accessToken: '' }, 'auth_error'],
    ])('redirects with an error when the provider answers %s', async (_name, result, message) => {
        const flow = setup(purpose({ requiresUser: false }))
        flow.providers.register(exchange(result) as any)

        expect(await flow.complete.execute({ provider: 'google', code: 'c', state: await begin(flow) })).toBe(`https://app/error?message=${message}`)
    })

    it('accepts a token that does not expire when the provider gives no refresh token', async () => {
        const flow = setup(purpose({ requiresUser: false }))
        flow.providers.register(exchange({ refreshToken: undefined }) as any)

        expect(await flow.complete.execute({ provider: 'google', code: 'c', state: await begin(flow) })).not.toContain('/error')
    })

    it('redirects with the missing scopes, and with a generic failure when the exchange breaks, telling the app', async () => {
        const flow = setup(purpose({ requiresUser: false }))
        const adapter = exchange()
        adapter.missingScopes = () => ['gmail.readonly'] as never[]
        flow.providers.register(adapter as any)

        expect(await flow.complete.execute({ provider: 'google', code: 'c', state: await begin(flow) })).toBe('https://app/error?message=missing_scopes')

        adapter.missingScopes = () => []
        adapter.exchangeCode = jest.fn(async () => { throw new Error('provider down') }) as any
        expect(await flow.complete.execute({ provider: 'google', code: 'c', state: await begin(flow) })).toBe('https://app/error?message=link_failed')
    })

    it('answers 401 when the purpose needs a user that does not exist any more', async () => {
        const flow = setup()
        flow.providers.register(exchange() as any)

        await expect(flow.complete.execute({ provider: 'google', code: 'c', state: await begin(flow, new ObjectId().toHexString()) })).rejects.toMatchObject({ statusCode: 401 })
    })

    it('has a function for the app that does the same', async () => {
        fakeMongo.reset()

        await expect(completeAuthorization({ provider: 'google', code: 'c', state: 'oauth_unknown' })).rejects.toMatchObject({ statusCode: 400 })
    })
})
