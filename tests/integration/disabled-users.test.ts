import { Scope } from '@common/db'
import { configure, resetConfig } from '@common/config'
import { ErrorMessage } from '@common/error'
import { eventBus } from '@common/events'
import { Actor } from '@common/base/actor'
import { LoginPurposeHandler, login, refreshSession, register } from '@modules/authentication'
import { OAuthFailure, OAuthResult, OAuthService, OAuthState } from '@modules/oauth/entities'
import { hashToken } from '@modules/authentication/helpers/tokens'
import { disableUser, enableUser, updateUser } from '@modules/users'
import { actorFor } from '../support/actors'
import { fakeMongo } from '../support/fake-mongo-client'

jest.mock('@common/db', () => jest.requireActual('@common/db'))
jest.mock('@common/db/mongo-db.client', () => ({
    MongoClient: class {},
    getMongoDBClient: () => require('../support/fake-mongo-client').fakeMongo,
}))

const PASSWORD = 'a-real-password'
const trusted = Scope.system('test: a trusted flow')

const users = () => fakeMongo.collection('users')
const catchError = async (promise: Promise<unknown>): Promise<any> => {
    try {
        await promise
    } catch (error) {
        return error
    }
}

describe('disabled users', () => {
    let id: string

    beforeEach(async () => {
        fakeMongo.reset()
        eventBus.clear()
        configure({ supportedLanguages: ['en', 'es'], defaultLanguage: 'en' })
        const session = await register({ payload: { email: 'ana@mail.com', password: PASSWORD, firstName: 'Ana' } })
        id = String(session.user._id)
    })

    afterAll(() => resetConfig())

    it('cannot log in, and the answer says why only when the password is right', async () => {
        await disableUser({ id, scope: trusted })

        expect(await catchError(login({ payload: { email: 'ana@mail.com', password: PASSWORD } }))).toMatchObject({ statusCode: 403, errorMessage: ErrorMessage.ACCOUNT_DISABLED })
        expect(await catchError(login({ payload: { email: 'ana@mail.com', password: 'wrong' } }))).toMatchObject({ statusCode: 401, errorMessage: ErrorMessage.INVALID_CREDENTIALS })
    })

    it('cannot refresh the session, and the whole session is revoked', async () => {
        const session = await login({ payload: { email: 'ana@mail.com', password: PASSWORD } })

        await disableUser({ id, scope: trusted })

        expect(await catchError(refreshSession({ refreshToken: session.refreshToken }))).toMatchObject({ statusCode: 401 })
        const family = fakeMongo.collection('refresh_tokens').docs.find(doc => doc.tokenHash === hashToken(session.refreshToken))!.familyId

        expect(fakeMongo.collection('refresh_tokens').docs.filter(doc => doc.familyId === family).every(doc => doc.revokedAt)).toBe(true)
    })

    it('logs in again when it is enabled, and keeps the data of the account', async () => {
        await disableUser({ id, scope: trusted })
        await enableUser({ id, scope: trusted })

        const session = await login({ payload: { email: 'ana@mail.com', password: PASSWORD } })

        expect(session.user).toMatchObject({ email: 'ana@mail.com', firstName: 'Ana' })
        expect(session.user.disabledAt).toBeUndefined()
        expect(users().docs[0].disabledAt).toBeUndefined()
    })

    it('records when it was disabled, once, and shows it in the answer', async () => {
        const first = await disableUser({ id, scope: trusted })
        const again = await disableUser({ id, scope: trusted })

        expect(first.disabledAt).toBeInstanceOf(Date)
        expect(String(again.disabledAt)).toBe(String(first.disabledAt))
        expect(users().docs[0].disabledAt).toEqual(first.disabledAt)
    })

    it('can only be disabled or enabled by a platform admin or a trusted flow', async () => {
        const stranger: Actor = actorFor({ _id: id, email: 'ana@mail.com' })

        expect(await catchError(disableUser({ id, actor: stranger }))).toMatchObject({ statusCode: 403 })
        expect(await catchError(enableUser({ id, actor: stranger }))).toMatchObject({ statusCode: 403 })
        expect(await catchError(disableUser({ id: '64b000000000000000000000', scope: trusted }))).toMatchObject({ statusCode: 404 })
        expect(users().docs[0].disabledAt).toBeUndefined()
    })

    it('cannot be written by the user, neither when registering nor when updating the account', async () => {
        await register({ payload: { email: 'bob@mail.com', password: PASSWORD, disabledAt: new Date() } as any })
        const bob = users().docs.find(doc => doc.email === 'bob@mail.com')!

        expect(bob.disabledAt).toBeUndefined()

        await updateUser({ id, payload: { firstName: 'Ana', disabledAt: new Date() } as any, actor: actorFor({ _id: id, email: 'ana@mail.com' }) })

        expect(users().docs[0].disabledAt).toBeUndefined()
    })

    describe('social login', () => {
        const state: OAuthState = { provider: 'google', purpose: 'login', service: OAuthService.LOGIN, redirectUri: 'https://api/cb', codeVerifier: 'v', expiresAt: Date.now() + 60000 }
        const google = (): OAuthResult => ({ accountId: '1', handle: 'ana@mail.com', name: 'Ana', email: 'ana@mail.com', emailVerified: true, accessToken: 'a', scopes: [] })
        const handler = new LoginPurposeHandler({ appUrl: 'https://app.example.com/' })

        it('redirects to the error page without a session', async () => {
            await disableUser({ id, scope: trusted })
            const sessions = fakeMongo.collection('refresh_tokens').docs.length

            const url = new URL(await handler.complete({ result: google(), state }))

            expect(url.pathname).toBe('/en/login/error')
            expect(url.searchParams.get('message')).toBe(OAuthFailure.ACCOUNT_DISABLED)
            expect(fakeMongo.collection('refresh_tokens').docs).toHaveLength(sessions)
        })

        it('logs in again once it is enabled', async () => {
            await disableUser({ id, scope: trusted })
            await enableUser({ id, scope: trusted })

            const url = new URL(await handler.complete({ result: google(), state }))

            expect(url.pathname).toBe('/en/login/success')
        })
    })
})
