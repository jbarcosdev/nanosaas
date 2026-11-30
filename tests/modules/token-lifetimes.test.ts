import jwt from 'jsonwebtoken'
import { login, refreshSession } from '@modules/authentication'
import { UserPassword } from '@modules/users/entities/user-password.value-object'
import { configure, getAccessTokenTtlSeconds, getRefreshTokenMaxAgeDays, getRefreshTokenTtlDays, resetConfig } from '@common/config'
import { runWithConfigs } from '@common/utils/config-context'
import { fakeMongo } from '../support/fake-mongo-client'

jest.mock('@common/utils/secret-manager', () => {
    const { getContextConfigs } = jest.requireActual('@common/utils/config-context')

    return { secretManager: { get: (key: string): string => (getContextConfigs() ? getContextConfigs()[key] : (global as any).__env?.[key]) ?? (key === 'JWT_SECRET' ? 'test-secret' : '') } }
})
jest.mock('@common/db', () => jest.requireActual('@common/db'))
jest.mock('@common/db/mongo-db.client', () => ({
    MongoClient: class {},
    getMongoDBClient: () => require('../support/fake-mongo-client').fakeMongo,
}))

const DAY = 24 * 60 * 60 * 1000
const PASSWORD = 'Secret123.'

const seed = async (role = 'user') => {
    await fakeMongo.collection('users').insertOne({ email: 'ana@mail.com', role, password: await UserPassword.create(PASSWORD) })
}

const signIn = () => login({ payload: { email: 'ana@mail.com', password: PASSWORD } })

describe('lifetime of the tokens', () => {
    beforeEach(() => {
        fakeMongo.reset()
        ;(global as any).__env = {}
    })

    afterEach(() => resetConfig())

    it('lasts one hour, 30 days and 90 days by default', () => {
        expect([getAccessTokenTtlSeconds(), getRefreshTokenTtlDays(), getRefreshTokenMaxAgeDays()]).toEqual([3600, 30, 90])
    })

    it('can be set with configure, and the access token carries it', async () => {
        await seed()
        configure({ accessTokenTtlSeconds: 600 })

        const result = await signIn()
        const claims: any = jwt.verify(result.accessToken, 'test-secret')

        expect(claims.exp - claims.iat).toBe(600)
        expect(result.expiresIn).toBe(600)
    })

    it('can be set in the environment, and the context of a request wins over configure', () => {
        ;(global as any).__env = { NANOSAAS_ACCESS_TOKEN_TTL_SECONDS: '900', NANOSAAS_REFRESH_TOKEN_TTL_DAYS: '14' }

        expect([getAccessTokenTtlSeconds(), getRefreshTokenTtlDays()]).toEqual([900, 14])

        configure({ accessTokenTtlSeconds: 300 })
        expect(getAccessTokenTtlSeconds()).toBe(300)

        runWithConfigs({ NANOSAAS_ACCESS_TOKEN_TTL_SECONDS: '120' }, () => expect(getAccessTokenTtlSeconds()).toBe(120))
    })

    it('limits the refresh token to the days that were set and to the maximum age of the session', async () => {
        await seed()
        configure({ refreshTokenTtlDays: 2, refreshTokenMaxAgeDays: 3 })

        const first = await signIn()
        const issued = Date.now()
        const expires = (value: string) => Math.round((new Date(value).getTime() - issued) / DAY)

        expect(expires(first.refreshExpiresAt)).toBe(2)

        const second = await refreshSession({ refreshToken: first.refreshToken })

        expect(expires(second.refreshExpiresAt)).toBe(2)
        expect(fakeMongo.collection('refresh_tokens').docs.every(doc => Math.round((new Date(doc.absoluteExpiresAt).getTime() - issued) / DAY) === 3)).toBe(true)
    })

    it('keeps the session of an admin as short as the regular one when that is shorter than a week', async () => {
        await seed('admin')
        configure({ refreshTokenTtlDays: 1, refreshTokenMaxAgeDays: 1 })

        const result = await signIn()

        expect(Math.round((new Date(result.refreshExpiresAt).getTime() - Date.now()) / DAY)).toBe(1)
    })

    it('refuses a value that is not a number greater than zero, so a typo does not make every token expire at once', () => {
        for (const value of [0, -5, Number.NaN]) {
            configure({ accessTokenTtlSeconds: value })

            expect(() => getAccessTokenTtlSeconds()).toThrow('must be a number greater than zero')
        }

        ;(global as any).__env = { NANOSAAS_REFRESH_TOKEN_TTL_DAYS: 'soon' }

        expect(() => getRefreshTokenTtlDays()).toThrow('NANOSAAS_REFRESH_TOKEN_TTL_DAYS')
    })
})
