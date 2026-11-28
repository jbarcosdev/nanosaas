import { configure, resetConfig } from '@common/config'
import { ErrorMessage } from '@common/error'
import { eventBus } from '@common/events'
import { RequestContext } from '@common/base/request-context'
import { setEmailProvider, EmailTemplate } from '@common/providers'
import { AuthEventType, recoverPassword, register, login } from '@modules/authentication'
import { registerUserExtension, userExtensions } from '@modules/users'
import { acquisitionExtension, marketingExtension } from '../support/user-extensions'
import { fakeMongo } from '../support/fake-mongo-client'

jest.mock('@common/db', () => jest.requireActual('@common/db'))
jest.mock('@common/db/mongo-db.client', () => ({
    MongoClient: class {},
    getMongoDBClient: () => require('../support/fake-mongo-client').fakeMongo,
}))

const PASSWORD = 'a-real-password'

const context = (timezone = 'America/Bogota', locale = 'es-CO') => RequestContext.fromJSON({ situation: { timezone, locale } })

describe('register', () => {
    beforeEach(() => {
        fakeMongo.reset()
        eventBus.clear()
        userExtensions.clear()
        configure({ supportedLanguages: ['en', 'es'], defaultLanguage: 'en' })
    })

    afterAll(() => {
        resetConfig()
        userExtensions.clear()
    })

    it('creates the user, its personal organization and a session, and tells the app', async () => {
        const registered = jest.fn(async () => undefined)
        eventBus.subscribe(AuthEventType.USER_REGISTERED, registered)

        const session = await register({ payload: { email: ' Ana@Mail.com ', password: PASSWORD, firstName: 'Ana' }, requestContext: context() })

        expect(session.accessToken).toBeDefined()
        expect(session.user).toMatchObject({ email: 'ana@mail.com', firstName: 'Ana', role: 'user' })
        expect(session.user).not.toHaveProperty('password')
        expect(fakeMongo.collection('users').docs[0].password).not.toBe(PASSWORD)
        expect(fakeMongo.collection('organizations').docs[0]).toMatchObject({ name: 'Ana', personal: true })
        expect(fakeMongo.collection('memberships').docs[0]).toMatchObject({ role: 'owner' })
        expect(fakeMongo.collection('refresh_tokens').docs).toHaveLength(1)
        expect(registered).toHaveBeenCalledTimes(1)
        await expect(login({ payload: { email: 'ana@mail.com', password: PASSWORD } })).resolves.toBeDefined()
    })

    it('seeds the preferences from the situation of the first request, and keeps what the client chose', async () => {
        await register({ payload: { email: 'ana@mail.com', password: PASSWORD }, requestContext: context() })
        await register({ payload: { email: 'bob@mail.com', password: PASSWORD, preferences: { language: { isoCode: 'en' } } }, requestContext: context() })

        const [ana, bob] = fakeMongo.collection('users').docs
        expect(ana.preferences).toMatchObject({ language: { isoCode: 'es' }, timezone: { ianaIdentifier: 'America/Bogota' }, country: { isoCode: 'CO' }, currency: { isoCode: 'COP' } })
        expect(bob.preferences.language.isoCode).toBe('en')
        expect(bob.preferences.country.isoCode).toBe('CO')
    })

    it('never lets the client choose the role, the properties or a field that an extension protects', async () => {
        registerUserExtension(marketingExtension)
        registerUserExtension(acquisitionExtension)

        await register({
            payload: { email: 'ana@mail.com', password: PASSWORD, role: 'admin', properties: { plan: 'free-forever' }, marketing: { drawNumber: '1' }, acquisition: { platform: 'ios', referrerCode: 'x' }, ownerId: 'someone', createdBy: 'someone' } as any,
        })

        const [user] = fakeMongo.collection('users').docs
        expect(user.role).toBe('user')
        expect(user.properties).toBeUndefined()
        expect(user.marketing).toBeUndefined()
        expect(user.acquisition).toEqual({ platform: 'ios' })
        expect(user.ownerId).toBeUndefined()
        expect(user.createdBy).toBeUndefined()
    })

    it('does not create a personal organization when the setting is off', async () => {
        configure({ personalOrganization: false })

        const session = await register({ payload: { email: 'ana@mail.com', password: PASSWORD } })

        expect(session.accessToken).toBeTruthy()
        expect(fakeMongo.collection('users').docs).toHaveLength(1)
        expect(fakeMongo.collection('organizations').docs).toHaveLength(0)
        expect(fakeMongo.collection('memberships').docs).toHaveLength(0)
    })

    it('refuses an email that is already registered, whatever its case', async () => {
        await register({ payload: { email: 'ana@mail.com', password: PASSWORD } })

        await expect(register({ payload: { email: 'ANA@mail.com', password: PASSWORD } })).rejects.toMatchObject({ statusCode: 409, errorMessage: ErrorMessage.EMAIL_ALREADY_REGISTERED })
        expect(fakeMongo.collection('users').docs).toHaveLength(1)
    })

    it.each([
        ['without a payload', undefined],
        ['without an email', { password: PASSWORD }],
        ['with a text that is not an email', { email: 'ana', password: PASSWORD }],
        ['with a short password', { email: 'ana@mail.com', password: 'short' }],
        ['without a password', { email: 'ana@mail.com' }],
    ])('answers 400 and creates nothing %s', async (_name, payload) => {
        await expect(register({ payload: payload as any })).rejects.toMatchObject({ statusCode: 400 })
        expect(fakeMongo.collection('users').docs).toHaveLength(0)
    })

    it('limits the registrations of an ip and tells how long to wait', async () => {
        for (let attempt = 0; attempt < 10; attempt++) await expect(register({ payload: {}, ipAddress: '7.7.7.7', rateLimit: true })).rejects.toMatchObject({ statusCode: 400 })

        await expect(register({ payload: {}, ipAddress: '7.7.7.7', rateLimit: true })).rejects.toMatchObject({ statusCode: 429, errorDetails: { retryAfterSeconds: 3600 } })
        await expect(register({ payload: { email: 'ana@mail.com', password: PASSWORD }, ipAddress: '8.8.8.8', rateLimit: true })).resolves.toBeDefined()
    })
})

describe('recover the password', () => {
    const provider = { send: jest.fn(async () => undefined) }

    beforeEach(async () => {
        fakeMongo.reset()
        eventBus.clear()
        provider.send.mockClear()
        setEmailProvider(provider)
        configure({ supportedLanguages: ['en', 'es'] })
        await register({ payload: { email: 'ana@mail.com', password: PASSWORD, firstName: 'Ana' }, requestContext: context() })
    })

    afterAll(() => {
        setEmailProvider(undefined)
        resetConfig()
    })

    const recover = (email: string, ipAddress = '1.1.1.1') => recoverPassword({ payload: { email }, ipAddress, resetUrl: (token, language) => `https://app.example.com/${language}/reset?token=${token}` })

    it('sends the link by email, in the language of the user, with a token that resets the password once', async () => {
        const requested = jest.fn(async () => undefined)
        eventBus.subscribe(AuthEventType.PASSWORD_RECOVERY_REQUESTED, requested)

        await recover('Ana@Mail.com')

        const [message] = provider.send.mock.calls[0] as any[]
        expect(message).toMatchObject({ to: 'ana@mail.com', template: EmailTemplate.PASSWORD_RESET, language: 'es', data: { firstName: 'Ana' } })
        expect(message.data.url).toMatch(/^https:\/\/app\.example\.com\/es\/reset\?token=[\w.-]+$/)
        expect(requested).toHaveBeenCalledTimes(1)
    })

    it('answers the same and sends nothing for an email that does not exist, but tells the app', async () => {
        const failed = jest.fn(async () => undefined)
        eventBus.subscribe(AuthEventType.PASSWORD_RECOVERY_FAILED, failed)

        await expect(recover('nobody@mail.com')).resolves.toBeUndefined()

        expect(provider.send).not.toHaveBeenCalled()
        expect(failed).toHaveBeenCalledWith(expect.objectContaining({ payload: expect.objectContaining({ email: 'nobody@mail.com' }) }))
    })

    it('limits the requests for an account, and then for an ip, with the time to wait', async () => {
        for (let attempt = 0; attempt < 3; attempt++) await recover('ana@mail.com', `2.2.2.${attempt}`)

        await expect(recover('ana@mail.com', '9.9.9.9')).rejects.toMatchObject({ statusCode: 429, errorDetails: { retryAfterSeconds: 3600 } })
        expect(provider.send).toHaveBeenCalledTimes(3)

        for (let attempt = 0; attempt < 10; attempt++) await recover(`other${attempt}@mail.com`, '3.3.3.3')
        await expect(recover('another@mail.com', '3.3.3.3')).rejects.toMatchObject({ statusCode: 429 })
    })

    it('needs an email and a way to build the link', async () => {
        await expect(recoverPassword({ payload: {}, resetUrl: () => '' })).rejects.toMatchObject({ statusCode: 400 })
        await expect(recoverPassword({ payload: { email: 'ana@mail.com' } })).rejects.toThrow('resetUrl')
    })
})
