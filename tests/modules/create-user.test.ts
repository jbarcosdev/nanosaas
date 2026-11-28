import { ObjectId } from 'mongodb'
import { CreateUserUseCase } from '@modules/users/use-cases/create-user.use-case'
import { Scope } from '@common/db/scope'
import { userExtensions, registerUserExtension } from '@modules/users'
import { UserPreferences } from '@modules/users/entities/user-preferences'
import { User } from '@modules/users/entities'
import { acquisitionExtension, marketingExtension } from '../support/user-extensions'
import { fakeMongo } from '../support/fake-mongo-client'

jest.mock('@common/utils/secret-manager', () => ({ secretManager: { get: (key: string): string => key === 'NANOSAAS_DB_NAME' ? 'nanosaas-test' : '' } }))
jest.mock('@common/db', () => jest.requireActual('@common/db'))
jest.mock('@common/db/mongo-db.client', () => ({
    MongoClient: class {},
    getMongoDBClient: () => require('../support/fake-mongo-client').fakeMongo,
}))

const users = () => fakeMongo.collection('users')
const payload = { email: 'new@endeavourai.co', password: 'a-real-password', role: 'user' } as any
const creator: any = { userId: new ObjectId().toHexString(), isAdmin: () => false }

describe('creating a user', () => {
    const create = (params: Record<string, any>) => new CreateUserUseCase().execute({ payload, ...params })

    beforeEach(() => {
        fakeMongo.reset()
        userExtensions.clear()
        registerUserExtension(marketingExtension)
        registerUserExtension(acquisitionExtension)
    })

    afterAll(() => userExtensions.clear())

    it('saves createdAt even when the scope has no user', async () => {
        await create({ scope: Scope.system('test') })

        expect(users().docs[0].createdAt).toBeInstanceOf(Date)
        expect(users().docs[0].createdBy).toBeUndefined()
    })

    it('removes the admin fields when a user creates it', async () => {
        await create({ actor: creator })

        expect(users().docs[0].role).toBeUndefined()
    })

    it('keeps the admin fields when the scope is trusted', async () => {
        await create({ scope: Scope.system('test') })

        expect(users().docs[0].role).toBe('user')
        expect(users().docs[0].createdAt).toBeInstanceOf(Date)
    })

    it('refuses to create a user without a user or a scope', async () => {
        await expect(create({})).rejects.toMatchObject({ statusCode: 401 })
        expect(users().docs).toHaveLength(0)
    })

    it('removes the draw number and the referrer code when a user creates it, and keeps them with a trusted scope', async () => {
        const extra = { marketing: { drawNumber: '1234' }, acquisition: { platform: 'ios', referrerCode: 'abc' } }

        await create({ actor: creator, payload: { ...payload, ...extra } })
        await create({ scope: Scope.system('test'), payload: { ...payload, email: 'other@endeavourai.co', ...extra } })

        expect(users().docs[0].marketing).toBeUndefined()
        expect(users().docs[0].acquisition?.referrerCode).toBeUndefined()
        expect(users().docs[1].marketing?.drawNumber).toBe('1234')
        expect(users().docs[1].acquisition?.referrerCode).toBe('abc')
    })

    it('saves who created the user when there is a current user', async () => {
        await create({ actor: creator })

        expect(String(users().docs[0].createdBy)).toBe(creator.userId)
        expect(users().docs[0].createdAt).toBeInstanceOf(Date)
    })

    it('does not keep a field that no extension registered, and the client cannot write the properties bag', async () => {
        userExtensions.clear()

        await create({ actor: creator, payload: { ...payload, marketing: { drawNumber: '1' }, properties: { plan: 'x' } } })
        await create({ scope: Scope.system('test'), payload: { ...payload, email: 'other@endeavourai.co', properties: { plan: 'x' } } })

        expect(users().docs[0].marketing).toBeUndefined()
        expect(users().docs[0].properties).toBeUndefined()
        expect(users().docs[1].properties).toEqual({ plan: 'x' })
    })
})

describe('user extensions', () => {
    beforeEach(() => userExtensions.clear())
    afterAll(() => userExtensions.clear())

    it('keeps the unknown preferences as properties of the instance and writes them back', () => {
        const preferences = UserPreferences.fromJSON({ language: { isoCode: 'es' }, defaultModel: { provider: 'anthropic', model: 'x' } })

        expect(preferences.defaultModel).toEqual({ provider: 'anthropic', model: 'x' })
        expect(preferences.toJSON()).toMatchObject({ defaultModel: { provider: 'anthropic', model: 'x' }, language: { isoCode: 'es' } })
    })

    it('parses a registered root extension into the user and serializes it again', () => {
        registerUserExtension(marketingExtension)

        const user = User.fromJSON({ email: 'a@mail.com', marketing: { drawNumber: '99' } } as any)

        expect((user as any).marketing.drawNumber).toBe('99')
        expect(user.toJSON()).toMatchObject({ marketing: { drawNumber: '99' } })
    })

    it('parses a registered preferences extension and protects it from the client when it is not writable', () => {
        registerUserExtension({ key: 'plan', location: 'preferences' as any, clientWritable: false, fromJSON: (value: string) => value.toUpperCase(), toJSON: (value: string) => value.toLowerCase() })

        expect(UserPreferences.fromJSON({ plan: 'pro' }).plan).toBe('PRO')
        expect(userExtensions.protectedPaths()).toContain('preferences.plan')
    })

    it('protects only the declared paths of a writable extension', () => {
        registerUserExtension(acquisitionExtension)

        expect(userExtensions.protectedPaths()).toEqual(['acquisition.referrerCode'])
    })
})
