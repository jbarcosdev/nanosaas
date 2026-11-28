import { Db } from 'mongodb'
import { collectionName } from '../db/collection'
import { logger } from '../logger'
import { CipherPurpose, decrypt, encrypt, isEncrypted, keyIdOf } from './cipher'
import { dataContext } from './contexts'
import { DecryptionError } from './errors'
import { getKeyProvider } from './key-ring'

export interface ReencryptOptions {
    db: Db
    collection: string
    paths: string[]
    decrypt?: (value: string, document: Record<string, any>) => string
    dryRun?: boolean
    batchSize?: number
    filter?: Record<string, unknown>
}

export interface ReencryptReport {
    dryRun: boolean
    scanned: number
    changed: number
    skipped: number
    conflicts: number
    failed: { id: string, path: string, reason: string }[]
}

const read = (document: Record<string, any>, path: string): unknown => path.split('.').reduce<any>((node, part) => node?.[part], document)

export async function reencrypt (options: ReencryptOptions): Promise<ReencryptReport> {
    const { db, collection, paths, batchSize = 100, filter = {}, dryRun = true } = options
    const target = db.collection(collectionName(collection))
    const report: ReencryptReport = { dryRun, scanned: 0, changed: 0, skipped: 0, conflicts: 0, failed: [] }
    const currentKeyId = getKeyProvider().current().id
    let last: unknown

    for (;;) {
        const documents = await target.find({ ...filter, ...(last ? { _id: { $gt: last } } : {}) } as any).sort({ _id: 1 }).limit(batchSize).toArray()
        if (!documents.length) break

        for (const document of documents) {
            last = document._id
            report.scanned++

            const set: Record<string, string> = {}
            const previous: Record<string, string> = {}

            for (const path of paths) {
                const value = read(document, path)
                if (typeof value !== 'string' || !value) continue

                try {
                    if (!options.decrypt && isEncrypted(value) && keyIdOf(value) === currentKeyId) continue

                    const plain = options.decrypt ? options.decrypt(value, document) : decrypt(value, { purpose: CipherPurpose.DATA, context: dataContext(collection, document._id, path) })
                    set[path] = encrypt(plain, { purpose: CipherPurpose.DATA, context: dataContext(collection, document._id, path) })
                    previous[path] = value
                } catch (error) {
                    report.failed.push({ id: String(document._id), path, reason: error instanceof DecryptionError ? error.reason : (error as Error).message })
                }
            }

            if (!Object.keys(set).length) {
                report.skipped++
                continue
            }

            if (dryRun) {
                report.changed++
                continue
            }

            const result = await target.updateOne({ _id: document._id, ...previous } as any, { $set: set })
            if (result.matchedCount) report.changed++
            else report.conflicts++
        }
    }

    logger.info({ collection, ...report, failed: report.failed.length }, '[Reencrypt] Finished')

    return report
}
