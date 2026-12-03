import { login, register, startUserSession } from '@modules/authentication'
import { isPlaceholderEmail, syncExternalUser, updateUser } from '@modules/users'
import { UserOrigin, UserRole } from '@modules/users/entities'
import { Scope } from '@common/db'
import { fakeMongo } from '../support/fake-mongo-client'

jest.mock('@common/utils/secret-manager', () => ({ secretManager: { get: (key: string): string => key === 'JWT_SECRET' ? 'test-secret' : '' } }))
jest.mock('@common/db', () => jest.requireActual('@common/db'))
jest.mock('@common/db/mongo-db.client', () => ({
    MongoClient: class {},
    getMongoDBClient: () => require('../support/fake-mongo-client').fakeMongo,
}))

const DOMAIN = 'tenant.users.invalid'
const users = () => fakeMongo.collection('users')
const scope = Scope.system('test: the product syncs a person')
const sync = (externalId: string, payload: Record<string, unknown> = {}, placeholderDomain: string | undefined = DOMAIN) => syncExternalUser({ externalId, payload, placeholderDomain, scope })

describe('external users', () => {
    beforeEach(() => fakeMongo.reset())

    it('are created without a password', async () => {
        const { user, created } = await sync('cus_1', { email: 'ana@mail.com', firstName: 'Ana' })

        expect(created).toBe(true)
        expect(user.externalId).toBe('cus_1')
        expect(users().docs[0].origin).toBe(UserOrigin.EXTERNAL)
        expect(users().docs[0].role).toBe(UserRole.USER)
        expect(users().docs[0].password).toBeUndefined()
        await expect(login({ payload: { email: 'ana@mail.com', password: 'Secret123.' } })).rejects.toMatchObject({ statusCode: 401 })
    })

    it('are updated by their external id and keep what is not sent', async () => {
        await sync('cus_1', { email: 'ana@mail.com', firstName: 'Ana', lastName: 'Gomez' })

        const { user, created } = await sync('cus_1', { firstName: 'Ana Maria' })

        expect(created).toBe(false)
        expect(user).toMatchObject({ email: 'ana@mail.com', firstName: 'Ana Maria', lastName: 'Gomez' })
        expect(users().docs).toHaveLength(1)
    })

    it('get a placeholder email when none is sent, a different one for each external id', async () => {
        await sync('acct|AB')
        await sync('acct|ab')
        await sync('acct|AB')

        const emails = users().docs.map(doc => doc.email)
        expect(emails).toHaveLength(2)
        expect(new Set(emails).size).toBe(2)
        expect(emails.every(email => isPlaceholderEmail(email) && email.endsWith(`@${DOMAIN}`))).toBe(true)
    })

    it('never take over the account that already has the email, and keep it as a contact', async () => {
        await register({ payload: { email: 'ana@mail.com', password: 'Secret123.' } })

        const { user, created } = await sync('cus_1', { email: 'ana@mail.com' })

        expect(created).toBe(true)
        expect(isPlaceholderEmail(user.email)).toBe(true)
        expect(user.properties?.contactEmail).toBe('ana@mail.com')
        expect(users().docs[0].password).toBeDefined()
        expect(users().docs[0].externalId).toBeUndefined()
    })

    it('drop the contact email once they get a free one', async () => {
        await register({ payload: { email: 'ana@mail.com', password: 'Secret123.' } })
        await sync('cus_1', { email: 'ana@mail.com' })

        const { user } = await sync('cus_1', { email: 'ana@mesa.app' })

        expect(user.email).toBe('ana@mesa.app')
        expect(user.properties?.contactEmail).toBeUndefined()
    })

    it('answer an error without a placeholder domain', async () => {
        await register({ payload: { email: 'ana@mail.com', password: 'Secret123.' } })

        await expect(syncExternalUser({ externalId: 'cus_1', payload: {}, scope })).rejects.toMatchObject({ statusCode: 400 })
        await expect(syncExternalUser({ externalId: 'cus_1', payload: { email: 'ana@mail.com' }, scope })).rejects.toMatchObject({ statusCode: 409 })
    })

    it('cannot be impersonated by registering a placeholder email', async () => {
        await expect(register({ payload: { email: `ext-1@${DOMAIN}`, password: 'Secret123.' } })).rejects.toMatchObject({ statusCode: 400 })
    })

    it('cannot get an external id through register or updateUser', async () => {
        await register({ payload: { email: 'ana@mail.com', password: 'Secret123.', externalId: 'cus_1' } })
        const id = users().docs[0]._id.toHexString()

        await updateUser({ id, payload: { externalId: 'cus_1' }, actor: { userId: id, isAdmin: () => false } as any })

        expect(users().docs[0].externalId).toBeUndefined()
    })

    it('refuse an external id that is not a clean text', async () => {
        await expect(sync({ $ne: null } as any)).rejects.toMatchObject({ statusCode: 400 })
        await expect(sync('<b>')).rejects.toMatchObject({ statusCode: 400 })
    })

    it('get a session unless they are disabled', async () => {
        const { user } = await sync('cus_1')
        const userId = String(user._id)

        await expect(startUserSession({ userId, scope })).resolves.toMatchObject({ accessToken: expect.any(String), refreshToken: expect.any(String) })

        users().docs[0].disabledAt = new Date()

        await expect(startUserSession({ userId, scope })).rejects.toMatchObject({ statusCode: 403 })
    })
})
