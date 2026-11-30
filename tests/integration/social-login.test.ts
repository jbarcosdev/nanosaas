import { configure, resetConfig } from '@common/config'
import { eventBus } from '@common/events'
import { RequestContext } from '@common/base/request-context'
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

    it('seeds the preferences of a new user from the situation of the browser that started the login', async () => {
        const requestContext = RequestContext.fromJSON({ situation: { timezone: 'America/Bogota', locale: 'es-CO' } })

        await handler.complete({ result: google(), state, requestContext })

        expect(fakeMongo.collection('users').docs[0].preferences).toMatchObject({ language: { isoCode: 'es' }, timezone: { ianaIdentifier: 'America/Bogota' }, country: { isoCode: 'CO' }, currency: { isoCode: 'COP' } })
    })

    it('logs in the existing user of that email without creating another', async () => {
        await register({ payload: { email: 'ana@gmail.com', password: 'a-real-password' } })

        const url = new URL(await handler.complete({ result: google(), state }))

        expect(url.pathname).toBe('/en/login/success')
        expect(fakeMongo.collection('users').docs).toHaveLength(1)
    })

    it('tells the app who logged in, new or existing, without the password', async () => {
        const logins: { email?: string, registered: boolean, picture?: string, properties?: unknown, hasPassword: boolean }[] = []
        const withHook = new LoginPurposeHandler({ appUrl: 'https://app.example.com/', onLogin: async (input, user, registered) => { logins.push({ email: user.email, registered, picture: input.result.picture, properties: user.properties, hasPassword: 'password' in user }) } })

        await withHook.complete({ result: google({ picture: 'https://photos.example.com/ana.jpg' }), state })
        fakeMongo.collection('users').docs[0].properties = { avatarUrl: 'https://cdn.example.com/ana.webp' }
        await withHook.complete({ result: google({ picture: 'https://photos.example.com/ana.jpg' }), state })

        expect(logins).toEqual([
            { email: 'ana@gmail.com', registered: true, picture: 'https://photos.example.com/ana.jpg', properties: undefined, hasPassword: false },
            { email: 'ana@gmail.com', registered: false, picture: 'https://photos.example.com/ana.jpg', properties: { avatarUrl: 'https://cdn.example.com/ana.webp' }, hasPassword: false },
        ])
    })

    it('lets the app refuse a login before anything is created, for new and existing users', async () => {
        const allowLogin = jest.fn(async (input: { result: OAuthResult }) => input.result.email!.endsWith('@zainar.com'))
        const guarded = new LoginPurposeHandler({ appUrl: 'https://app.example.com/', allowLogin })

        const refused = new URL(await guarded.complete({ result: google(), state }))

        expect(refused.pathname).toBe('/en/login/error')
        expect(refused.searchParams.get('message')).toBe(OAuthFailure.NOT_ALLOWED)
        expect(fakeMongo.collection('users').docs).toHaveLength(0)
        expect(fakeMongo.collection('refresh_tokens').docs).toHaveLength(0)

        const accepted = new URL(await guarded.complete({ result: google({ email: 'ana@zainar.com', handle: 'ana@zainar.com' }), state }))

        expect(accepted.pathname).toBe('/en/login/success')
        expect(fakeMongo.collection('users').docs).toHaveLength(1)
    })

    it('does not call the login hook for an email the provider did not verify', async () => {
        const onLogin = jest.fn(async () => undefined)

        await new LoginPurposeHandler({ appUrl: 'https://app.example.com/', onLogin }).complete({ result: google({ emailVerified: false }), state })

        expect(onLogin).not.toHaveBeenCalled()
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

    it('reads the photo of a Google account and ignores the default silhouette', () => {
        const google = new GoogleOAuthProvider()

        expect(claims(google, { sub: '1', email: 'a@gmail.com', picture: 'https://lh3.googleusercontent.com/a/photo=s96-c' }).picture).toBe('https://lh3.googleusercontent.com/a/photo=s96-c')
        expect(claims(google, { sub: '1', email: 'a@gmail.com', picture: 'https://lh3.googleusercontent.com/a/default-user=s96-c' }).picture).toBeUndefined()
        expect(claims(google, { sub: '1', email: 'a@gmail.com', picture: 'not a url' }).picture).toBeUndefined()
        expect(claims(google, { sub: '1', email: 'a@gmail.com' }).picture).toBeUndefined()
    })

    it('reads the primary verified email of a GitHub account', async () => {
        const responses: Record<string, unknown> = {
            'https://github.com/login/oauth/access_token': { access_token: 'gho_1', scope: 'read:user,user:email' },
            'https://api.github.com/user': { id: 7, login: 'ana', name: null, avatar_url: 'https://avatars.githubusercontent.com/u/7' },
            'https://api.github.com/user/emails': [{ email: 'old@mail.com', primary: false, verified: true }, { email: 'ana@mail.com', primary: true, verified: true }],
        }
        const fetchMock = jest.spyOn(global, 'fetch').mockImplementation((async (url: string) => new Response(JSON.stringify(responses[url]))) as any)

        const result = await new GitHubOAuthProvider({ clientId: 'c', clientSecret: 's' }).exchangeCode({ code: 'x', service: OAuthService.LOGIN, redirectUri: 'https://api/cb', codeVerifier: 'v' })

        fetchMock.mockRestore()

        expect(result).toMatchObject({ accountId: '7', handle: 'ana', name: 'ana', email: 'ana@mail.com', emailVerified: true, picture: 'https://avatars.githubusercontent.com/u/7', scopes: ['read:user', 'user:email'] })
    })
})
