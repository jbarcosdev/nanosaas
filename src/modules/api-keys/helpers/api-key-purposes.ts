export enum ApiKeyPurpose {
    API = 'api',
}

export interface ApiKeyHolder {
    userId: string
    organizationId?: string
}

export interface ApiKeyPurposeDefinition {
    purpose: string
    maxActive?: number
    assertAllowed?: (holder: ApiKeyHolder) => void | Promise<void>
}

export type ResolvedApiKeyPurpose = ApiKeyPurposeDefinition & { maxActive: number }

const DEFAULT_MAX_ACTIVE = 20

export class ApiKeyPurposeRegistry {
    private readonly definitions = new Map<string, ApiKeyPurposeDefinition>()

    constructor () {
        for (const purpose of Object.values(ApiKeyPurpose)) this.register({ purpose })
    }

    register (...definitions: ApiKeyPurposeDefinition[]): void {
        for (const definition of definitions) this.definitions.set(definition.purpose, definition)
    }

    has (purpose: string): boolean {
        return this.definitions.has(purpose)
    }

    resolve (purpose: string): ResolvedApiKeyPurpose | undefined {
        const definition = this.definitions.get(purpose)

        return definition ? { ...definition, maxActive: definition.maxActive ?? DEFAULT_MAX_ACTIVE } : undefined
    }

    list (): string[] {
        return [...this.definitions.keys()]
    }
}

export const apiKeyPurposes = new ApiKeyPurposeRegistry()
