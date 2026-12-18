import { GenericOAuthProvider } from '@modules/oauth/providers/generic.provider'

const settings = {
    provider: 'slack',
    authorizationEndpoint: 'https://slack.test/authorize',
    tokenEndpoint: 'https://slack.test/token',
    clientId: 'client-1',
    clientSecret: 'secret-1',
    services: { slack: { scopes: ['chat:write', 'users:read'], required: [] } },
}

const request = { service: 'slack', state: 'state-1', redirectUri: 'https://app.test/callback', codeChallenge: 'challenge-1' }

describe('the options of a generic provider', () => {
    afterEach(() => jest.restoreAllMocks())

    const answer = (body: Record<string, unknown>) => jest.spyOn(global, 'fetch').mockImplementation(async () => new Response(JSON.stringify(body), { status: 200 }))

    it('asks for json in the code exchange and the refresh by default', async () => {
        const spy = answer({ access_token: 'access-1' })
        const provider = new GenericOAuthProvider(settings)

        await provider.exchangeCode({ service: 'slack', code: 'code-1', redirectUri: request.redirectUri, codeVerifier: 'verifier-1' })
        await provider.refreshAccessToken('refresh-1')

        for (const [, init] of spy.mock.calls) expect((init?.headers as Record<string, string>).Accept).toBe('application/json')
    })

    it('adds and overrides the headers of the token requests', async () => {
        const spy = answer({ access_token: 'access-1' })
        const provider = new GenericOAuthProvider({ ...settings, tokenHeaders: { Accept: 'application/vnd.test+json', 'X-Api-Version': '2' } })

        await provider.exchangeCode({ service: 'slack', code: 'code-1', redirectUri: request.redirectUri, codeVerifier: 'verifier-1' })
        await provider.refreshAccessToken('refresh-1')

        for (const [, init] of spy.mock.calls) expect(init?.headers).toMatchObject({ Accept: 'application/vnd.test+json', 'X-Api-Version': '2' })
    })

    it('sends the scopes as scope by default', () => {
        const query = new URL(new GenericOAuthProvider(settings).authorizationUrl(request)).searchParams

        expect(query.get('scope')).toBe('chat:write users:read')
        expect(query.has('user_scope')).toBe(false)
    })

    it('sends the scopes with the parameter that the provider asks for', () => {
        const query = new URL(new GenericOAuthProvider({ ...settings, scopeParameter: 'user_scope' }).authorizationUrl(request)).searchParams

        expect(query.get('user_scope')).toBe('chat:write users:read')
        expect(query.has('scope')).toBe(false)
    })

    it('reads the tokens of the code from the root by default', async () => {
        answer({ access_token: 'access-1', refresh_token: 'refresh-1', expires_in: 43200, scope: 'chat:write' })

        const result = await new GenericOAuthProvider({ ...settings, userInfoEndpoint: undefined }).exchangeCode({ service: 'slack', code: 'code-1', redirectUri: request.redirectUri, codeVerifier: 'verifier-1' })

        expect(result).toMatchObject({ accessToken: 'access-1', refreshToken: 'refresh-1', scopes: ['chat:write'] })
    })

    it('reads the tokens of the code from the path that the provider uses', async () => {
        answer({ ok: true, authed_user: { id: 'U1', access_token: 'access-1', refresh_token: 'refresh-1', expires_in: 43200, scope: 'chat:write,users:read' } })

        const result = await new GenericOAuthProvider({ ...settings, codeTokenPath: 'authed_user' }).exchangeCode({ service: 'slack', code: 'code-1', redirectUri: request.redirectUri, codeVerifier: 'verifier-1' })

        expect(result).toMatchObject({ accessToken: 'access-1', refreshToken: 'refresh-1', scopes: ['chat:write', 'users:read'] })
        expect(result.expiresAt).toBeInstanceOf(Date)
    })

    it('gives an empty token when the path is not in the answer', async () => {
        answer({ ok: false, error: 'invalid_code' })

        const result = await new GenericOAuthProvider({ ...settings, codeTokenPath: 'authed_user' }).exchangeCode({ service: 'slack', code: 'code-1', redirectUri: request.redirectUri, codeVerifier: 'verifier-1' })

        expect(result.accessToken).toBe('')
    })

    it('keeps reading the refresh from the root', async () => {
        answer({ access_token: 'access-2', refresh_token: 'refresh-2', expires_in: 43200 })

        const refreshed = await new GenericOAuthProvider({ ...settings, codeTokenPath: 'authed_user' }).refreshAccessToken('refresh-1')

        expect(refreshed).toMatchObject({ accessToken: 'access-2', refreshToken: 'refresh-2' })
    })
})
