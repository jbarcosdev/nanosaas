import { ObjectId } from 'mongodb'
import { CipherPurpose, decrypt, encrypt, isEncrypted } from '../crypto/cipher'
import { dataContext } from '../crypto/contexts'
import { DecryptionError } from '../crypto/errors'

type Document = Record<string, any>

const isObject = (value: unknown): value is Document => Boolean(value) && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date) && !(value instanceof ObjectId)

const read = (document: Document, path: string): unknown => path.split('.').reduce<any>((node, part) => node?.[part], document)

const write = (document: Document, path: string, value: unknown): Document => {
    const [head, ...rest] = path.split('.')
    if (!rest.length) return { ...document, [head]: value }

    return { ...document, [head]: write(isObject(document[head]) ? document[head] : {}, rest.join('.'), value) }
}

export class EncryptedFields {
    constructor (private readonly collection: string, private readonly paths: string[] = []) {
        for (const path of paths) {
            if (paths.some(other => other !== path && other.startsWith(`${path}.`))) throw new Error(`[Mongo Repository] The encrypted field ${path} contains another encrypted field`)
        }
    }

    get enabled (): boolean {
        return this.paths.length > 0
    }

    private encryptValue (value: unknown, id: unknown, path: string): unknown {
        if (value === undefined || value === null) return value
        if (typeof value !== 'string' || !value) throw new Error(`[Mongo Repository] The encrypted field ${path} of ${this.collection} must be a text that is not empty`)
        if (isEncrypted(value)) throw new Error(`[Mongo Repository] The value of ${path} of ${this.collection} looks encrypted already, give the plain value`)

        return encrypt(value, { purpose: CipherPurpose.DATA, context: dataContext(this.collection, id, path) })
    }

    encryptDocument (document: Document, id: unknown): Document {
        return this.paths.reduce((result, path) => {
            const value = read(result, path)

            return value === undefined || value === null ? result : write(result, path, this.encryptValue(value, id, path))
        }, document)
    }

    touches (fields: Document | undefined): boolean {
        return Object.keys(fields ?? {}).some(key => this.paths.some(path => key === path || path.startsWith(`${key}.`) || key.startsWith(`${path}.`)))
    }

    encryptSet (set: Document, id: unknown): Document {
        let result = { ...set }

        for (const path of this.paths) {
            for (const key of Object.keys(result)) {
                if (key.startsWith(`${path}.`)) throw new Error(`[Mongo Repository] ${key} is inside the encrypted field ${path}, set the whole field`)

                if (key === path) result[key] = this.encryptValue(result[key], id, path)
                else if (path.startsWith(`${key}.`)) {
                    const inner = path.slice(key.length + 1)
                    const value = isObject(result[key]) ? read(result[key], inner) : undefined

                    if (value !== undefined && value !== null) result[key] = write(result[key], inner, this.encryptValue(value, id, path))
                }
            }
        }

        return result
    }

    decryptDocument<D> (document: D): D {
        if (!this.enabled || !document) return document

        const source = document as unknown as Document

        for (const path of this.paths) {
            const value = read(source, path)
            if (value === undefined || value === null) continue

            if (source._id === undefined) throw new Error(`[Mongo Repository] The document of ${this.collection} came without _id and its ${path} cannot be decrypted`)

            try {
                const plain = decrypt(value as string, { purpose: CipherPurpose.DATA, context: dataContext(this.collection, source._id, path) })
                const parts = path.split('.')
                const owner = parts.slice(0, -1).reduce<any>((node, part) => node[part], source)
                owner[parts[parts.length - 1]] = plain
            } catch (error) {
                if (error instanceof DecryptionError) throw new DecryptionError(error.reason, `${error.message} (${this.collection}, ${String(source._id)}, ${path})`, { ...error.details, collection: this.collection, id: String(source._id), path })

                throw error
            }
        }

        return document
    }

    assertNotQueried (filter: unknown): void {
        if (!this.enabled || !filter || typeof filter !== 'object') return

        for (const [key, value] of Object.entries(filter as Document)) {
            if (this.paths.some(path => key === path || key.startsWith(`${path}.`))) throw new Error(`[Mongo Repository] ${key} is encrypted and cannot be used to search`)
            if (value && typeof value === 'object' && !(value instanceof ObjectId) && !(value instanceof Date)) this.assertNotQueried(value)
        }
    }

    assertProjection (select: unknown): void {
        if (!this.enabled || !select || typeof select !== 'object') return

        const id = (select as Document)._id
        if (id === 0 || id === false) throw new Error(`[Mongo Repository] ${this.collection} has encrypted fields, so _id cannot be left out of the projection`)
    }

    assertNotField (field: string): void {
        if (this.paths.some(path => field === path || field.startsWith(`${path}.`))) throw new Error(`[Mongo Repository] ${field} is encrypted and cannot be used here`)
    }
}
