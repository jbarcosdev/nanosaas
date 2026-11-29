import { login, issuePasswordResetToken, resetPassword } from '@modules/authentication'
import { AuthEventType } from '@modules/authentication/helpers/auth-events'
import { changePassword, updateUser } from '@modules/users'
import { UserPassword } from '@modules/users/entities/user-password.value-object'
import { eventBus } from '@common/events'
import { ErrorMessage } from '@common/error'
import { fakeMongo } from '../support/fake-mongo-client'

jest.mock('@common/utils/secret-manager', () => ({ secretManager: { get: (key: string): string => key === 'JWT_SECRET' ? 'test-secret' : '' } }))
jest.mock('@common/db', () => jest.requireActual('@common/db'))
jest.mock('@common/db/mongo-db.client', () => ({
    MongoClient: class {},
    getMongoDBClient: () => require('../support/fake-mongo-client').fakeMongo,
}))

const PASSWORD = 'Secret123.'
const NEW_PASSWORD = 'NewSecret456.'

const users = () => fakeMongo.collection('users')

let userId: string
let actor: any

const events = () => {
    const seen: any[] = []
    for (const type of Object.values(AuthEventType)) eventBus.subscribe(type, async event => { seen.push(event) })

    return seen
}

describe('changing the password with the current one', () => {
    beforeEach(async () => {
        fakeMongo.reset()
        eventBus.clear()
        userId = (await users().insertOne({ email: 'ana@mail.com', firstName: 'Ana', role: 'user', password: await UserPassword.create(PASSWORD) })).insertedId.toHexString()
        actor = { userId, isAdmin: () => false }
    })

    const change = (extra: Record<string, unknown> = {}) => changePassword({ id: userId, password: NEW_PASSWORD, actor, requireCurrentPassword: true, ...extra } as any)
    const stored = async () => UserPassword.compare(PASSWORD, users().docs[0].password)

    it('needs the current password when it is asked to', async () => {
        await expect(change()).rejects.toMatchObject({ statusCode: 400, errorMessage: ErrorMessage.CURRENT_PASSWORD_REQUIRED })
        expect(await stored()).toBe(true)
    })

    it('refuses a wrong current password with a 400 and leaves the password as it was', async () => {
        const seen = events()

        await expect(change({ currentPassword: 'wrong-pass' })).rejects.toMatchObject({ statusCode: 400, errorMessage: ErrorMessage.INVALID_CURRENT_PASSWORD })

        expect(await stored()).toBe(true)
        expect(seen.map(event => event.type)).toEqual([AuthEventType.PASSWORD_CHANGE_FAILED])
        expect(seen[0].payload).toMatchObject({ userId, email: 'ana@mail.com', locked: false })
    })

    it('changes it with the right one, and says so with an event', async () => {
        const seen = events()

        await change({ currentPassword: PASSWORD, ipAddress: '1.2.3.4' })

        expect(await UserPassword.compare(NEW_PASSWORD, users().docs[0].password)).toBe(true)
        expect(seen.map(event => event.type)).toEqual([AuthEventType.PASSWORD_CHANGED])
        expect(seen[0].payload).toEqual({ userId, email: 'ana@mail.com', ipAddress: '1.2.3.4' })
    })

    it('limits the wrong attempts when it is asked to, and keeps the lock even for the right password', async () => {
        for (let attempt = 0; attempt < 4; attempt++) await expect(change({ currentPassword: 'wrong-pass', rateLimit: true })).rejects.toMatchObject({ statusCode: 400 })

        const seen = events()
        await expect(change({ currentPassword: 'wrong-pass', rateLimit: true })).rejects.toMatchObject({ statusCode: 400 })
        expect(seen[0].payload.locked).toBe(true)

        await expect(change({ currentPassword: PASSWORD, rateLimit: true })).rejects.toMatchObject({ statusCode: 429, errorMessage: ErrorMessage.TOO_MANY_ATTEMPTS, errorDetails: { retryAfterSeconds: expect.any(Number) } })
        expect(await stored()).toBe(true)
    })

    it('forgets the failed attempts after a success', async () => {
        for (let attempt = 0; attempt < 3; attempt++) await expect(change({ currentPassword: 'wrong-pass', rateLimit: true })).rejects.toMatchObject({ statusCode: 400 })
        await change({ currentPassword: PASSWORD, rateLimit: true })
        await users().findOneAndUpdate({ _id: users().docs[0]._id }, { $set: { password: await UserPassword.create(PASSWORD) } })

        for (let attempt = 0; attempt < 4; attempt++) await expect(change({ currentPassword: 'wrong-pass', rateLimit: true })).rejects.toMatchObject({ statusCode: 400 })
    })

    it('does not ask for the current password unless it is told to, as the reset does, and still says it changed', async () => {
        const seen = events()

        await changePassword({ id: userId, password: NEW_PASSWORD, actor } as any)

        expect(await UserPassword.compare(NEW_PASSWORD, users().docs[0].password)).toBe(true)
        expect(seen.map(event => event.type)).toEqual([AuthEventType.PASSWORD_CHANGED])
    })

    it('says it changed when the password is reset with a token', async () => {
        const issued = await issuePasswordResetToken({ payload: { email: 'ana@mail.com' } } as any)
        const seen = events()

        await resetPassword({ token: issued!.token, password: NEW_PASSWORD } as any)

        expect(seen.map(event => event.type)).toEqual([AuthEventType.PASSWORD_CHANGED])
        await expect(login({ payload: { email: 'ana@mail.com', password: NEW_PASSWORD } })).resolves.toBeDefined()
    })
})

describe('removing fields of a user', () => {
    beforeEach(async () => {
        fakeMongo.reset()
        const { insertedId } = await users().insertOne({
            email: 'ana@mail.com',
            firstName: 'Ana',
            lastName: 'Gomez',
            role: 'user',
            password: await UserPassword.create(PASSWORD),
            preferences: { language: { isoCode: 'es' }, timezone: { ianaIdentifier: 'America/Lima' }, currency: { isoCode: 'PEN' } },
        })
        userId = insertedId.toHexString()
        actor = { userId, isAdmin: () => false }
    })

    const update = (props: Record<string, unknown>) => updateUser({ id: userId, actor, ...props } as any)

    it('removes the paths that are listed and leaves the sibling fields', async () => {
        await update({ unset: ['lastName', 'preferences.timezone'] })

        const doc = users().docs[0]

        expect(doc.lastName).toBeUndefined()
        expect(doc.firstName).toBe('Ana')
        expect(doc.preferences.timezone).toBeUndefined()
        expect(doc.preferences.language).toEqual({ isoCode: 'es' })
        expect(doc.preferences.currency).toEqual({ isoCode: 'PEN' })
    })

    it('sets and removes in the same call', async () => {
        await update({ payload: { firstName: 'Anita' }, unset: ['lastName'] })

        expect(users().docs[0]).toMatchObject({ firstName: 'Anita' })
        expect(users().docs[0].lastName).toBeUndefined()
    })

    it.each([['email'], ['password'], ['_id'], ['email.x']])('refuses to remove %s', async path => {
        await expect(update({ unset: [path] })).rejects.toMatchObject({ statusCode: 400 })
        expect(users().docs[0].email).toBe('ana@mail.com')
    })

    it.each([['lastName'], [['']], [[1]]])('refuses an unset that is not a list of paths: %j', async unset => {
        await expect(update({ unset })).rejects.toMatchObject({ statusCode: 400 })
    })

    it('does not remove the role of a user, as it does not let a client set it', async () => {
        await update({ unset: ['role'] })

        expect(users().docs[0].role).toBe('user')
    })

    it('still needs something to change', async () => {
        await expect(update({})).rejects.toThrow(/Payload is required/)
        await expect(update({ unset: [] })).rejects.toThrow(/Payload is required/)
    })
})
