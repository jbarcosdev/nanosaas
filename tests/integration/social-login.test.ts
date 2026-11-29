import { configure, resetConfig } from '@common/config'
import { eventBus } from '@common/events'
import { AuthEventType, LoginPurposeHandler, register } from '@modules/authentication'
import { OAuthFailure, OAuthResult, OAuthService, OAuthState } from '@modules/oauth/entities'
import { GitHubOAuthProvider, GoogleOAuthProvider, MicrosoftOAuthProvider } from '@modules/oauth/providers'
import { fakeMongo } from '../support/fake-mongo-client'

jest.mock('@common/db', () => jest.requireActual('@common/db'))
jest.mock('@common/db/mongo-db.client', () => ({
    MongoClient: class {},
    getMongoDBClient: () => require('../support/fake-mongo-client').fakeMongo,
}))

const state: OAuthState = { provider: 'google', purpose: 'login', service: OAuthService.LOGIN, redirectUri: 'https://api/cb', codeVerifier: 'v', expiresAt: Date.now() + 60000 }
const google = (extra: Partial<OAuthResult> = {}): OAuthResult => ({ accountId: '1', handle: 'ana@gmail.com', name: 'Ana María Pérez', email: 'ana@gmail.com', emailVerified: true, accessToken: 'a', scopes: [], ...extra })

describe('social login', () => {
    const handler = new LoginPurposeHandler({ appUrl: 'https://app.example.com/' })

    beforeEach(() => {
        fakeMongo.reset()
        eventBus.clear()
        configure({ supportedLanguages: ['en', 'es'], defaultLanguage: 'en' })
    })

    afterAll(() => resetConfig())

    it('registers an unknown user with a personal organization and sends the session in the fragment', async () => {
        const registered = jest.fn(async () => undefined)
        eventBus.subscribe(AuthEventType.USER_REGISTERED, registered)

        const url = new URL(await handler.complete({ result: google(), state }))

        expect(url.origin + url.pathname).toBe('https://app.example.com/en/login/success')
        expect(new URLSearchParams(url.hash.slice(1)).get('accessToken')).toBeTruthy()
        expect(fakeMongo.collection('users').docs[0]).toMatchObject({ email: 'ana@gmail.com', firstName: 'Ana', lastName: 'María Pérez' })
        expect(fakeMongo.collection('organizations').docs[0]).toMatchObject({ personal: true })
        expect(fakeMongo.collection('refresh_tokens').docs).toHaveLength(1)
        expect(registered).toHaveBeenCalledTimes(1)
    })

    it('logs in the existing user of that email without creating another', async () => {
        await register({ payload: { email: 'ana@gmail.com', password: 'a-real-password' } })

        const url = new URL(await handler.complete({ result: google(), state }))

        expect(url.pathname).toBe('/en/login/success')
        expect(fakeMongo.collection('users').docs).toHaveLength(1)
    })

    it('refuses an email that the provider did not verify', async () => {
        await register({ payload: { email: 'ana@gmail.com', password: 'a-real-password' } })

        const url = new URL(await handler.complete({ result: google({ emailVerified: false }), state }))

        expect(url.pathname).toBe('/en/login/error')
        expect(url.searchParams.get('message')).toBe(OAuthFailure.EMAIL_NOT_VERIFIED)
        expect(fakeMongo.collection('refresh_tokens').docs).toHaveLength(1)
    })

    it('does not force consent for the login service', () => {
        const provider = new GoogleOAuthProvider({ clientId: 'client' })
        const url = new URL(provider.authorizationUrl({ service: OAuthService.LOGIN, state: 's', redirectUri: 'https://api/cb', codeChallenge: 'c' }))

        expect(url.searchParams.get('prompt')).toBeNull()
        expect(url.searchParams.get('scope')).toBe('openid email profile')
    })
})

describe('provider claims', () => {
    const claims = (provider: object, values: Record<string, unknown>) => (provider as any).profileOf(values)

    it('trusts a Microsoft email only for personal accounts or a verified domain', () => {
        const microsoft = new MicrosoftOAuthProvider()
        const personal = '9188040d-6c67-4c5b-b112-36a304b66dad'

        expect(claims(microsoft, { email: 'a@outlook.com', tid: personal }).emailVerified).toBe(true)
        expect(claims(microsoft, { email: 'a@empresa.com', tid: 'other' }).emailVerified).toBe(false)
        expect(claims(microsoft, { email: 'a@empresa.com', tid: 'other', xms_edov: '1' }).emailVerified).toBe(true)
        expect(claims(microsoft, { tid: personal, preferred_username: 'a@outlook.com' }).emailVerified).toBe(false)
    })

    it('reads the primary verified email of a GitHub account', async () => {
        const responses: Record<string, unknown> = {
            'https://github.com/login/oauth/access_token': { access_token: 'gho_1', scope: 'read:user,user:email' },
            'https://api.github.com/user': { id: 7, login: 'ana', name: null },
            'https://api.github.com/user/emails': [{ email: 'old@mail.com', primary: false, verified: true }, { email: 'ana@mail.com', primary: true, verified: true }],
        }
        const fetchMock = jest.spyOn(global, 'fetch').mockImplementation((async (url: string) => new Response(JSON.stringify(responses[url]))) as any)

        const result = await new GitHubOAuthProvider({ clientId: 'c', clientSecret: 's' }).exchangeCode({ code: 'x', service: OAuthService.LOGIN, redirectUri: 'https://api/cb', codeVerifier: 'v' })

        fetchMock.mockRestore()

        expect(result).toMatchObject({ accountId: '7', handle: 'ana', name: 'ana', email: 'ana@mail.com', emailVerified: true, scopes: ['read:user', 'user:email'] })
    })
})
