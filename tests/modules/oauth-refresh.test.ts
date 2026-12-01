import { GenericOAuthProvider } from '@modules/oauth/providers/generic.provider'

const provider = new GenericOAuthProvider({
    provider: 'slack',
    authorizationEndpoint: 'https://slack.test/authorize',
    tokenEndpoint: 'https://slack.test/token',
    clientId: 'client-1',
    clientSecret: 'secret-1',
    services: { slack: { scopes: ['chat:write'], required: [] } },
})

describe('refreshing an access token', () => {
    afterEach(() => jest.restoreAllMocks())

    const answer = (body: Record<string, unknown>) => jest.spyOn(global, 'fetch').mockResolvedValue(new Response(JSON.stringify(body), { status: 200 }))

    it('gives the new refresh token that the provider rotates', async () => {
        answer({ access_token: 'access-2', refresh_token: 'refresh-2', expires_in: 43200 })

        const refreshed = await provider.refreshAccessToken('refresh-1')

        expect(refreshed).toMatchObject({ accessToken: 'access-2', refreshToken: 'refresh-2' })
        expect(refreshed.expiresAt).toBeInstanceOf(Date)
    })

    it('gives none when the provider does not rotate', async () => {
        answer({ access_token: 'access-2', expires_in: 3600 })

        expect((await provider.refreshAccessToken('refresh-1')).refreshToken).toBeUndefined()
    })
})
