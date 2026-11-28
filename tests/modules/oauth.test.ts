import { callbackUri, createCodeChallenge, createCodeVerifier } from '@modules/oauth/helpers'
import { AuthorizationState, OAuthStateStore } from '@modules/oauth/helpers/authorization-state'
import { GoogleOAuthProvider } from '@modules/oauth/providers/google.provider'
import { OAuthState } from '@modules/oauth/entities'
import { configure, resetConfig } from '@common/config'

class MemoryStateStore implements OAuthStateStore {
    items = new Map<string, OAuthState>()

    async save (id: string, state: OAuthState) { this.items.set(id, state) }
    async take (id: string) {
        const state = this.items.get(id)
        this.items.delete(id)
        return state
    }
}

const base = { provider: 'google', purpose: 'integration', service: 'gmail', redirectUri: 'https://api/cb', codeVerifier: 'v' }

describe('oauth', () => {
    afterEach(() => resetConfig())

    it('builds the callback uri from the api base url', () => {
        configure({ apiBaseUrl: 'https://api.example.com/' })

        expect(callbackUri('google')).toBe('https://api.example.com/oauth/google/callback')
    })

    it('creates a PKCE challenge that is the sha256 of the verifier', () => {
        const verifier = createCodeVerifier()

        expect(createCodeChallenge(verifier)).toMatch(/^[\w-]{43}$/)
        expect(createCodeChallenge(verifier)).toBe(createCodeChallenge(verifier))
    })

    it('uses the state only once and only for its provider', async () => {
        const state = new AuthorizationState(new MemoryStateStore())
        const id = await state.create(base)

        expect(await state.consume(id, 'microsoft')).toBeUndefined()
        expect(await state.consume(id, 'google')).toBeUndefined()

        const second = await state.create(base)
        expect(await state.consume(second, 'google')).toMatchObject({ service: 'gmail' })
        expect(await state.consume(second, 'google')).toBeUndefined()
    })

    it('puts the scopes of the service, PKCE and offline access in the authorization url', () => {
        const provider = new GoogleOAuthProvider({ clientId: 'client' })
        const url = new URL(provider.authorizationUrl({ service: 'gmail', state: 's', redirectUri: 'https://api/cb', codeChallenge: 'c' }))

        expect(url.searchParams.get('client_id')).toBe('client')
        expect(url.searchParams.get('scope')).toContain('gmail.readonly')
        expect(url.searchParams.get('code_challenge_method')).toBe('S256')
        expect(url.searchParams.get('access_type')).toBe('offline')
    })

    it('reports the required scopes that were not granted and lets an app add a service', () => {
        const provider = new GoogleOAuthProvider({ services: { sheets: { scopes: ['openid', 'sheets'], required: ['sheets'] } } })

        expect(provider.supports('sheets')).toBe(true)
        expect(provider.missingScopes('sheets', ['openid'])).toEqual(['sheets'])
        expect(provider.missingScopes('gmail', ['https://www.googleapis.com/auth/gmail.readonly'])).toEqual([])
    })
})
