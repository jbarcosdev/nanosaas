import { register } from '@modules/authentication'
import { LoginPurposeHandler } from '@modules/authentication/purposes/login.purpose'
import { updateUser } from '@modules/users'
import { OAuthProvider } from '@modules/oauth/entities'
import { UserOrigin } from '@modules/users/entities'
import { fakeMongo } from '../support/fake-mongo-client'

jest.mock('@common/utils/secret-manager', () => ({ secretManager: { get: (key: string): string => key === 'JWT_SECRET' ? 'test-secret' : '' } }))
jest.mock('@common/db', () => jest.requireActual('@common/db'))
jest.mock('@common/db/mongo-db.client', () => ({
    MongoClient: class {},
    getMongoDBClient: () => require('../support/fake-mongo-client').fakeMongo,
}))

const users = () => fakeMongo.collection('users')

describe('the origin of a user', () => {
    beforeEach(() => fakeMongo.reset())

    it('is the form when the person registers with a password, whatever the client sends', async () => {
        await register({ payload: { email: 'ana@mail.com', password: 'Secret123.', origin: OAuthProvider.GITHUB } })

        expect(users().docs[0].origin).toBe(UserOrigin.FORM)
    })

    it('is the provider when the person registers with a social login', async () => {
        const handler = new LoginPurposeHandler({ appUrl: 'https://app.example' })
        const input: any = {
            result: { accountId: '1', handle: 'ana@mail.com', email: 'ana@mail.com', emailVerified: true, name: 'Ana Gomez', accessToken: 'a', scopes: [] },
            state: { provider: OAuthProvider.GOOGLE, returnPath: '/' },
        }

        await handler.complete(input)

        expect(users().docs[0].origin).toBe(OAuthProvider.GOOGLE)
    })

    it('keeps the identifier of a provider that the app registered', async () => {
        const handler = new LoginPurposeHandler({ appUrl: 'https://app.example' })

        await handler.complete({ result: { accountId: '1', handle: 'ana@mail.com', email: 'ana@mail.com', emailVerified: true, accessToken: 'a', scopes: [] }, state: { provider: 'okta', returnPath: '/' } } as any)

        expect(users().docs[0].origin).toBe('okta')
    })

    it('does not change when the person logs in later with another provider', async () => {
        await register({ payload: { email: 'ana@mail.com', password: 'Secret123.' } })
        const handler = new LoginPurposeHandler({ appUrl: 'https://app.example' })

        await handler.complete({ result: { accountId: '1', handle: 'ana@mail.com', email: 'ana@mail.com', emailVerified: true, accessToken: 'a', scopes: [] }, state: { provider: OAuthProvider.GOOGLE, returnPath: '/' } } as any)

        expect(users().docs[0].origin).toBe(UserOrigin.FORM)
    })

    it('cannot be written through updateUser', async () => {
        await register({ payload: { email: 'ana@mail.com', password: 'Secret123.' } })
        const id = users().docs[0]._id.toHexString()

        await updateUser({ id, payload: { origin: OAuthProvider.GITHUB }, actor: { userId: id, isAdmin: () => false } as any })

        expect(users().docs[0].origin).toBe(UserOrigin.FORM)
    })
})
