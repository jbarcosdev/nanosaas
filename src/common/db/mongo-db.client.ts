import {
    Db,
    DbOptions,
    MongoClient as BaseMongoCLient,
    MongoClientOptions,
} from 'mongodb'
import { getAppName, getDatabaseUri, settingKey } from '../config'
import { reportError } from '../error'
import { logger } from '../logger'
import { secretManager } from '../utils/secret-manager'

export class MongoClient {
    private client: BaseMongoCLient
    private logger = logger

    private isConnected = false

    constructor (uri: string, options?: MongoClientOptions) {
        if (!uri) throw new Error('[Mongo Client]: uri parameter is required')
        this.client = new BaseMongoCLient(uri, {
            maxPoolSize: Number(secretManager.get(settingKey('MONGO_MAX_POOL_SIZE'))) || 3,
            minPoolSize: 0,
            maxIdleTimeMS: 10000,
            appName: getAppName(),
            ...options,
            connectTimeoutMS: 5000,
            serverSelectionTimeoutMS: 5000,
        })
        this.logger.info('[Mongo Client] Client initialized')
    }

    async connect (): Promise<void> {
        if (!this.client) throw new Error('[Mongo Client]: Client is not initialized')
        if (!this.isConnected) {
            await this.client.connect()
            this.isConnected = true
            this.logger.info('[Mongo Client]: Connected to MongoDB')
        }
    }

    async close (force?: boolean): Promise<void> {
        await this.client.close(force || false)
        this.isConnected = false
    }

    async db (dbName?: string, options?: DbOptions): Promise<Db> {
        try {
            await this.connect()
        } catch (error: any) {
            this.logger.error('[Mongo Client]: Error connecting to MongoDB')
            await reportError(`Error connecting to MongoDB: ${error.message}`, { source: 'mongo', error })

            throw error
        }

        return this.client.db(dbName, options)
    }
}

const mongoDBClients = new Map<string, MongoClient>()

export type MongoDBClientProvider = (envVarName?: string) => MongoClient | undefined

let clientProvider: MongoDBClientProvider | undefined

export function setMongoDBClientProvider (provider?: MongoDBClientProvider): void {
    clientProvider = provider
}

export function getMongoDBClient (envVarName?: string): MongoClient | undefined {
    if (clientProvider) return clientProvider(envVarName)

    const connString = envVarName ? secretManager.get(envVarName) : getDatabaseUri()
    if (!connString) return undefined

    let client = mongoDBClients.get(connString)
    if (!client) {
        client = new MongoClient(connString, {})
        mongoDBClients.set(connString, client)
    }

    return client
}
