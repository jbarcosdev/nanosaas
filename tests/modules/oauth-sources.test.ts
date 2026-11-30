import jwt from 'jsonwebtoken'
import { GenericOAuthProvider, OAuthProviderRegistry } from '@modules/oauth/providers'
import { OAuthPurposeRegistry } from '@modules/oauth/purposes'
import { StartAuthorizationUseCase } from '@modules/oauth/use-cases/start-authorization.use-case'

describe('providers from a source', () => {
    const settings = {
        provider: 'zainar',
        authorizationEndpoint: 'https://login.zainar.test/authorize',
        tokenEndpoint: 'https://login.zainar.test/token',
        clientId: 'client-1',
        clientSecret: 'secret-1',
        services: { zainar: { scopes: ['openid', 'email', 'crm'], required: ['crm'] } },
        authorizationParams: { access_type: 'offline', prompt: 'consent' },
    }

    afterEach(() => jest.restoreAllMocks())

    it('builds the authorization url with the scopes of the service and the extra parameters', () => {
        const url = new URL(new GenericOAuthProvider(settings).authorizationUrl({ service: 'zainar', state: 's', redirectUri: 'https://api/cb', codeChallenge: 'c' }))

        expect(url.origin + url.pathname).toBe('https://login.zainar.test/authorize')
        expect(url.searchParams.get('client_id')).toBe('client-1')
        expect(url.searchParams.get('scope')).toBe('openid email crm')
        expect(url.searchParams.get('code_challenge_method')).toBe('S256')
        expect(url.searchParams.get('access_type')).toBe('offline')
    })

    it('says which required scopes were not granted', () => {
        const provider = new GenericOAuthProvider(settings)

        expect(provider.supports('zainar')).toBe(true)
        expect(provider.supports('other')).toBe(false)
        expect(provider.missingScopes('zainar', ['openid'])).toEqual(['crm'])
        expect(provider.missingScopes('zainar', ['CRM'])).toEqual([])
    })

    const answer = (token: object, profile?: object) => jest.spyOn(global, 'fetch').mockImplementation(async (url: any) => {
        const body = String(url).includes('userinfo') ? profile : token

        return new Response(JSON.stringify(body), { status: 200 })
    })

    it('reads the account from the id token when there is one', async () => {
        const idToken = jwt.sign({ sub: 'u-1', email: 'ana@zainar.com', email_verified: true }, 'test-key')
        answer({ access_token: 'a', refresh_token: 'r', id_token: idToken, scope: 'openid crm' })

        const result = await new GenericOAuthProvider(settings).exchangeCode({ code: 'c', service: 'zainar', redirectUri: 'https://api/cb', codeVerifier: 'v' })

        expect(result).toMatchObject({ accountId: 'u-1', handle: 'ana@zainar.com', email: 'ana@zainar.com', emailVerified: true, refreshToken: 'r', scopes: ['openid', 'crm'] })
    })

    it('asks the user info endpoint when the token has no identity, with the names of the claims of the app', async () => {
        const fetch = answer({ access_token: 'a', refresh_token: 'r', scope: 'crm' }, { id: 42, login: 'ana-z', mail: 'ana@zainar.com' })
        const provider = new GenericOAuthProvider({ ...settings, userInfoEndpoint: 'https://api.zainar.test/userinfo', claims: { accountId: 'id', handle: 'login', email: 'mail' } })

        const result = await provider.exchangeCode({ code: 'c', service: 'zainar', redirectUri: 'https://api/cb', codeVerifier: 'v' })

        expect(result).toMatchObject({ accountId: '42', handle: 'ana-z', email: 'ana@zainar.com', accessToken: 'a' })
        expect(fetch).toHaveBeenLastCalledWith('https://api.zainar.test/userinfo', expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer a' }) }))
    })

    it('lets the start of an authorization use a provider that only the source knows', async () => {
        const providers = new OAuthProviderRegistry()
        providers.setSource({ find: async provider => provider === 'zainar' ? new GenericOAuthProvider(settings) : undefined })
        const purposes = new OAuthPurposeRegistry()
        purposes.register({ purpose: 'integration', requiresUser: false, prepare: async () => ({}), complete: async () => '', failure: () => '' })
        const states = { create: jest.fn(async () => 'state-1') } as any

        const { authorizationUrl } = await new StartAuthorizationUseCase(states, providers, purposes).execute({ provider: 'zainar', payload: { purpose: 'integration', service: 'zainar' } })

        expect(authorizationUrl).toContain('https://login.zainar.test/authorize')
        await expect(new StartAuthorizationUseCase(states, providers, purposes).execute({ provider: 'missing', payload: { purpose: 'integration', service: 'zainar' } })).rejects.toMatchObject({ statusCode: 400 })
    })
})
