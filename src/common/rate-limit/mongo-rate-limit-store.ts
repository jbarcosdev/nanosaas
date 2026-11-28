import { Collection, IndexSpec, MongoRepository } from '../db'
import { RateLimitRecord, RateLimitStore } from './rate-limit-store'

interface RateLimitDocument extends RateLimitRecord {
    _id: string
    expiresAt: Date
}

export const RATE_LIMITS_INDEXES: IndexSpec[] = [{ collection: Collection.RATE_LIMITS, indexes: [{ key: { expiresAt: 1 }, expireAfterSeconds: 0 }] }]

export class MongoRateLimitStore implements RateLimitStore {
    private readonly _ = new MongoRepository<RateLimitDocument>({ collection: Collection.RATE_LIMITS })

    async find (key: string): Promise<RateLimitRecord | undefined> {
        const document = await this._.findOne({ where: { _id: key } })

        return document ? { count: document.count, windowStart: document.windowStart, lockedUntil: document.lockedUntil } : undefined
    }

    async save (key: string, record: RateLimitRecord, ttlSeconds: number): Promise<void> {
        const db = await this.collection()

        await db.updateOne({ _id: key as any }, { $set: { ...record, expiresAt: new Date(Date.now() + ttlSeconds * 1000) } }, { upsert: true })
    }

    async saveIfAbsent (key: string, ttlSeconds: number): Promise<boolean> {
        const db = await this.collection()
        const result = await db.updateOne({ _id: key as any }, { $setOnInsert: { count: 1, windowStart: Date.now(), lockedUntil: 0, expiresAt: new Date(Date.now() + ttlSeconds * 1000) } }, { upsert: true })

        return result.upsertedCount > 0
    }

    private async collection () {
        return this._.raw()
    }
}
