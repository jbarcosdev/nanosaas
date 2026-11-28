import { Db, IndexDescription } from 'mongodb'
import { logger } from '../logger'
import { collectionName } from './collection'

export interface IndexSpec {
    collection: string
    indexes: IndexDescription[]
}

export async function ensureIndexes (db: Db, specs: IndexSpec[]): Promise<void> {
    for (const { collection, indexes } of specs) {
        if (!indexes.length) continue

        const name = collectionName(collection)

        await db.collection(name).createIndexes(indexes)
        logger.info({ collection: name, count: indexes.length }, '[Indexes] Ensured')
    }
}
