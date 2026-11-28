import { randomBytes } from 'node:crypto'
import { Collection, IndexSpec, MongoRepository } from '@common/db'
import { OAuthState } from '../entities'

export const OAUTH_STATE_TTL_SECONDS = 10 * 60

const KEY_PREFIX = 'oauth_'

export interface OAuthStateStore {
    save (id: string, state: OAuthState, ttlSeconds: number): Promise<void>
    take (id: string): Promise<OAuthState | undefined>
}

interface OAuthStateDocument extends OAuthState {
    _id: string
    ttlAt: Date
}

export const OAUTH_STATES_INDEXES: IndexSpec[] = [{ collection: Collection.OAUTH_STATES, indexes: [{ key: { ttlAt: 1 }, expireAfterSeconds: 0 }] }]

export class MongoOAuthStateStore implements OAuthStateStore {
    private readonly _ = new MongoRepository<OAuthStateDocument>({ collection: Collection.OAUTH_STATES })

    async save (id: string, state: OAuthState, ttlSeconds: number): Promise<void> {
        const collection = await this._.raw()

        await collection.insertOne({ _id: id as any, ...state, ttlAt: new Date(Date.now() + (ttlSeconds + 60) * 1000) })
    }

    async take (id: string): Promise<OAuthState | undefined> {
        const collection = await this._.raw()
        const document = await collection.findOneAndDelete({ _id: id as any })
        if (!document) return undefined

        const { _id, ttlAt, ...state } = document as unknown as OAuthStateDocument

        return state
    }
}

export class AuthorizationState {
    constructor (private readonly store: OAuthStateStore = new MongoOAuthStateStore()) {}

    async create (state: Omit<OAuthState, 'expiresAt'>): Promise<string> {
        const id = `${KEY_PREFIX}${randomBytes(24).toString('base64url')}`

        await this.store.save(id, { ...state, expiresAt: Date.now() + OAUTH_STATE_TTL_SECONDS * 1000 }, OAUTH_STATE_TTL_SECONDS)

        return id
    }

    async consume (id: unknown, provider: string): Promise<OAuthState | undefined> {
        if (typeof id !== 'string' || !id.startsWith(KEY_PREFIX)) return undefined

        const state = await this.store.take(id)
        if (!state || state.provider !== provider || state.expiresAt < Date.now()) return undefined

        return state
    }
}
