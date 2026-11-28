export enum ExtensionLocation {
    ROOT = 'root',
    PREFERENCES = 'preferences',
}

export interface EntityExtension<TProps = any, TValue = any> {
    key: string
    location?: ExtensionLocation
    clientWritable?: boolean
    protectedPaths?: string[]
    fromJSON (props: TProps): TValue
    toJSON (value: TValue): TProps
}

export class ExtensionRegistry {
    private readonly extensions = new Map<string, EntityExtension>()

    private id (key: string, location: ExtensionLocation): string {
        return `${location}:${key}`
    }

    register (extension: EntityExtension): void {
        const location = extension.location ?? ExtensionLocation.ROOT

        this.extensions.set(this.id(extension.key, location), { ...extension, location })
    }

    get (key: string, location: ExtensionLocation = ExtensionLocation.ROOT): EntityExtension | undefined {
        return this.extensions.get(this.id(key, location))
    }

    list (location: ExtensionLocation = ExtensionLocation.ROOT): EntityExtension[] {
        return [...this.extensions.values()].filter(extension => extension.location === location)
    }

    protectedPaths (): string[] {
        return [...this.extensions.values()].flatMap(extension => {
            const base = extension.location === ExtensionLocation.PREFERENCES ? `preferences.${extension.key}` : extension.key
            if (!extension.clientWritable) return [base]

            return (extension.protectedPaths ?? []).map(path => `${base}.${path}`)
        })
    }

    clear (): void {
        this.extensions.clear()
    }
}

export const CONTROL_FIELDS = ['_id', '__v', 'ownerId', 'organizationId', 'sharedWith', 'createdAt', 'createdBy', 'updatedAt', 'updatedBy', 'deletedAt', 'deletedBy', 'deletedReason', 'archivedAt', 'archivedBy']

export const applyExtensions = (target: object, json: object, registry: ExtensionRegistry): void => {
    for (const extension of registry.list()) {
        const value = (json as Record<string, unknown>)[extension.key]
        if (value !== undefined && value !== null) (target as Record<string, any>)[extension.key] = extension.fromJSON(value)
    }
}

export const extensionsToJSON = (source: object, registry: ExtensionRegistry): Record<string, unknown> => Object.fromEntries(registry.list().flatMap(extension => {
    const value = (source as Record<string, any>)[extension.key]

    return value === undefined ? [] : [[extension.key, extension.toJSON(value)]]
}))

export const omitPaths = <T extends Record<string, any>>(value: T, paths: string[]): T => {
    const clone: Record<string, any> = { ...value }

    for (const path of paths) {
        const [head, ...rest] = path.split('.')
        if (!(head in clone)) continue

        if (!rest.length) {
            delete clone[head]
            continue
        }

        const child = clone[head]
        if (child && typeof child === 'object' && !Array.isArray(child) && !(child instanceof Date)) {
            const cleaned = omitPaths(child, [rest.join('.')])
            if (Object.keys(cleaned).length) clone[head] = cleaned
            else delete clone[head]
        }
    }

    return clone as T
}
