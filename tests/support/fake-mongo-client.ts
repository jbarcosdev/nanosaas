import { ObjectId } from 'mongodb'

type Doc = Record<string, any>

function clone<T> (value: T): T {
    if (value instanceof ObjectId) return new ObjectId(value.toHexString()) as T
    if (value instanceof Date) return new Date(value.getTime()) as T
    if (Array.isArray(value)) return value.map(item => clone(item)) as T
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, clone(item)])) as T
    return value
}

function withoutUndefined<T> (value: T): T {
    if (value instanceof ObjectId || value instanceof Date) return value
    if (Array.isArray(value)) return value.map(item => withoutUndefined(item)) as T
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined).map(([key, item]) => [key, withoutUndefined(item)])) as T
    return value
}

const comparable = (value: any): any => value instanceof Date ? value.getTime() : value instanceof ObjectId ? value.toHexString() : value

function isOperators (value: any): boolean {
    return Boolean(value) && typeof value === 'object' && !(value instanceof Date) && !(value instanceof ObjectId) && Object.keys(value).length > 0 && Object.keys(value).every(key => key.startsWith('$'))
}

function matchesValue (actual: any, wanted: any): boolean {
    if (isOperators(wanted)) {
        return Object.entries(wanted).every(([operator, expected]: [string, any]) => {
            const present = actual !== undefined && actual !== null

            switch (operator) {
                case '$exists': return expected ? actual !== undefined : actual === undefined
                case '$ne': return comparable(actual) !== comparable(expected)
                case '$lte': return present && comparable(actual) <= comparable(expected)
                case '$lt': return present && comparable(actual) < comparable(expected)
                case '$gte': return present && comparable(actual) >= comparable(expected)
                case '$gt': return present && comparable(actual) > comparable(expected)
                case '$in': return (expected as any[]).some(item => String(comparable(item)) === String(comparable(actual)))
                case '$elemMatch': return Array.isArray(actual) && actual.some(item => matches(item, expected as Doc))
                case '$nin': return !(expected as any[]).some(item => String(comparable(item)) === String(comparable(actual)))
                default: throw new Error(`The fake mongo client does not support ${operator}`)
            }
        })
    }

    if (Array.isArray(actual) && !Array.isArray(wanted) && wanted !== null) return actual.some(item => String(comparable(item)) === String(comparable(wanted)))

    return wanted === null ? actual == null : String(comparable(actual)) === String(comparable(wanted))
}

function getPath (source: Doc, path: string): any {
    return path.split('.').reduce((node: any, part) => node?.[part], source)
}

function matches (doc: Doc, filter: Doc): boolean {
    return Object.entries(filter).every(([key, wanted]) => {
        if (key === '$or') return (wanted as Doc[]).some(branch => matches(doc, branch))
        if (key === '$and') return (wanted as Doc[]).every(branch => matches(doc, branch))
        return matchesValue(getPath(doc, key), wanted)
    })
}

function setPath (target: Doc, path: string, value: any): void {
    const parts = path.split('.')
    let cursor = target
    for (const part of parts.slice(0, -1)) cursor = cursor[part] ??= {}
    cursor[parts[parts.length - 1]] = value
}

function deletePath (target: Doc, path: string): void {
    const parts = path.split('.')
    let cursor: any = target
    for (const part of parts.slice(0, -1)) {
        cursor = cursor?.[part]
        if (!cursor || typeof cursor !== 'object') return
    }
    delete cursor[parts[parts.length - 1]]
}

function project (doc: Doc, projection?: Record<string, 0 | 1>): Doc {
    const entries = Object.entries(projection ?? {})
    if (!entries.length) return doc

    if (entries.every(([, flag]) => flag === 0)) {
        const copy = clone(doc)
        for (const [path] of entries) deletePath(copy, path)
        return copy
    }

    const picked: Doc = { _id: doc._id }
    for (const [path, flag] of entries) if (flag) setPath(picked, path, clone(getPath(doc, path)))

    return picked
}

class FakeCollection {
    docs: Doc[] = []
    beforeUpdate?: () => void

    async insertOne (doc: Doc) {
        const stored = clone({ _id: new ObjectId(), ...withoutUndefined(doc) })
        this.docs.push(stored)
        return { insertedId: stored._id }
    }

    async findOne (filter: Doc, options: { projection?: Record<string, 0 | 1> } = {}) {
        const found = this.docs.find(doc => matches(doc, filter))
        return found ? project(clone(found), options.projection) : null
    }

    find (filter: Doc, options: { projection?: Record<string, 0 | 1> } = {}) {
        let found = this.docs.filter(doc => matches(doc, filter)).map(doc => clone(doc))
        const cursor = {
            skip: (count: number) => {
                found = found.slice(count)
                return cursor
            },
            limit: (count: number) => {
                found = found.slice(0, count)
                return cursor
            },
            sort: (spec: Record<string, 1 | -1>) => {
                found = found.sort((a, b) => {
                    for (const [key, direction] of Object.entries(spec)) {
                        const left = comparable(getPath(a, key)) ?? ''
                        const right = comparable(getPath(b, key)) ?? ''
                        if (left !== right) return (left < right ? -1 : 1) * direction
                    }
                    return 0
                })
                return cursor
            },
            toArray: async () => found.map(doc => project(doc, options.projection)),
        }
        return cursor
    }

    async countDocuments (filter: Doc) {
        return this.docs.filter(doc => matches(doc, filter)).length
    }

    async deleteOne (filter: Doc) {
        const index = this.docs.findIndex(doc => matches(doc, filter))
        if (index === -1) return { deletedCount: 0 }

        this.docs.splice(index, 1)
        return { deletedCount: 1 }
    }

    async deleteMany (filter: Doc) {
        const before = this.docs.length
        this.docs = this.docs.filter(doc => !matches(doc, filter))

        return { deletedCount: before - this.docs.length }
    }

    async findOneAndDelete (filter: Doc) {
        const index = this.docs.findIndex(doc => matches(doc, filter))
        if (index === -1) return null

        const [removed] = this.docs.splice(index, 1)

        return clone(removed)
    }

    async insertMany (docs: Doc[]) {
        const insertedIds: Record<number, ObjectId> = {}
        for (const [index, doc] of docs.entries()) insertedIds[index] = (await this.insertOne(doc)).insertedId

        return { insertedIds }
    }

    async updateOne (filter: Doc, update: { $set?: Doc, $unset?: Doc, $inc?: Record<string, number>, $setOnInsert?: Doc }, options: { upsert?: boolean } = {}) {
        const doc = this.docs.find(candidate => matches(candidate, filter))

        if (doc) {
            this.apply(doc, update)
            return { matchedCount: 1, modifiedCount: 1, upsertedCount: 0 }
        }

        if (!options.upsert) return { matchedCount: 0, modifiedCount: 0, upsertedCount: 0 }

        const created: Doc = { ...Object.fromEntries(Object.entries(filter).filter(([key]) => !key.startsWith('$') && typeof matchesValue === 'function' && !isOperators(filter[key]))) }
        await this.insertOne(created)
        const stored = this.docs[this.docs.length - 1]
        stored._id = filter._id ?? stored._id
        this.apply(stored, update)
        for (const [path, value] of Object.entries(update.$setOnInsert ?? {})) setPath(stored, path, clone(value))

        return { matchedCount: 0, modifiedCount: 0, upsertedCount: 1 }
    }

    async findOneAndUpdate (filter: Doc, update: { $set?: Doc, $unset?: Doc, $inc?: Record<string, number> }, options: { returnDocument?: 'before' | 'after' } = {}) {
        this.beforeUpdate?.()

        const doc = this.docs.find(candidate => matches(candidate, filter))
        if (!doc) return null

        const before = clone(doc)

        this.apply(doc, update)

        return options.returnDocument === 'before' ? before : clone(doc)
    }

    async updateMany (filter: Doc, update: { $set?: Doc, $unset?: Doc, $inc?: Record<string, number> }) {
        const found = this.docs.filter(candidate => matches(candidate, filter))

        for (const doc of found) this.apply(doc, update)

        return { modifiedCount: found.length }
    }

    private apply (doc: Doc, update: { $set?: Doc, $unset?: Doc, $inc?: Record<string, number> }) {
        for (const [path, value] of Object.entries(update.$set ?? {})) setPath(doc, path, clone(value))
        for (const path of Object.keys(update.$unset ?? {})) deletePath(doc, path)
        for (const [path, amount] of Object.entries(update.$inc ?? {})) doc[path] = (doc[path] ?? 0) + amount
    }
}

class FakeMongoClient {
    private readonly collections = new Map<string, FakeCollection>()

    reset (): void {
        this.collections.clear()
    }

    names (): string[] {
        return [...this.collections.entries()].filter(([, collection]) => collection.docs.length > 0).map(([name]) => name).sort()
    }

    collection (name: string): FakeCollection {
        if (!this.collections.has(name)) this.collections.set(name, new FakeCollection())
        return this.collections.get(name)!
    }

    async db () {
        return { collection: (name: string) => this.collection(name) }
    }
}

export const fakeMongo = new FakeMongoClient()
