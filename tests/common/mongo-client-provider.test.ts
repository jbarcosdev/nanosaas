import { configure, resetConfig } from '@common/config'
import { getMongoDBClient, setMongoDBClientProvider } from '@common/db/mongo-db.client'

describe('setMongoDBClientProvider', () => {
    beforeEach(() => {
        resetConfig()
        configure({ appName: 'tests', dbUri: 'mongodb://localhost:27017' })
    })

    afterEach(() => setMongoDBClientProvider())

    it('returns the client of the provider for every repository', () => {
        const fake = { db: jest.fn() } as any
        setMongoDBClientProvider(() => fake)

        expect(getMongoDBClient()).toBe(fake)
    })

    it('passes the name of the variable to the provider', () => {
        const provider = jest.fn(() => undefined)
        setMongoDBClientProvider(provider)

        getMongoDBClient('OTHER_DB_URI')

        expect(provider).toHaveBeenCalledWith('OTHER_DB_URI')
    })

    it('restores the default client when it is called with no argument', () => {
        setMongoDBClientProvider(() => undefined)
        setMongoDBClientProvider()

        expect(getMongoDBClient()).toBeDefined()
    })
})
