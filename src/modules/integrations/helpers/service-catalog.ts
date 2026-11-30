import { OAuthProvider } from '@modules/oauth/entities'
import { IntegrationKind, IntegrationOwnership, IntegrationService } from '../entities/integration-enums'

export interface ServiceDefinition {
    service: string
    kind: string
    provider: string
    ownership?: IntegrationOwnership
}

export interface IntegrationServiceSource {
    find (service: string): Promise<ServiceDefinition | undefined>
    list (): Promise<ServiceDefinition[]>
}

export class IntegrationServiceCatalog {
    private readonly definitions = new Map<string, ServiceDefinition>()
    private source?: IntegrationServiceSource

    register (definition: ServiceDefinition): void {
        this.definitions.set(definition.service, definition)
    }

    setSource (source?: IntegrationServiceSource): void {
        this.source = source
    }

    has (service: string): boolean {
        return this.definitions.has(service)
    }

    get (service: string): ServiceDefinition | undefined {
        return this.definitions.get(service)
    }

    kindOf (service: string): string | undefined {
        return this.definitions.get(service)?.kind
    }

    providerOf (service: string): string | undefined {
        return this.definitions.get(service)?.provider
    }

    servicesOfKind (kind: string): string[] {
        return [...this.definitions.values()].filter(definition => definition.kind === kind).map(definition => definition.service)
    }

    siblingsOf (service: string): string[] {
        const provider = this.providerOf(service)

        return [...this.definitions.values()].filter(definition => definition.provider === provider).map(definition => definition.service)
    }

    async resolve (service: string): Promise<ServiceDefinition | undefined> {
        return this.definitions.get(service) ?? await this.source?.find(service)
    }

    async list (): Promise<ServiceDefinition[]> {
        const fromSource = (await this.source?.list()) ?? []

        return [...this.definitions.values(), ...fromSource.filter(definition => !this.definitions.has(definition.service))]
    }

    async servicesByKind (kind: string): Promise<string[]> {
        return (await this.list()).filter(definition => definition.kind === kind).map(definition => definition.service)
    }

    async siblings (service: string): Promise<string[]> {
        const provider = (await this.resolve(service))?.provider

        return (await this.list()).filter(definition => definition.provider === provider).map(definition => definition.service)
    }
}

export const ownershipOf = (definition?: ServiceDefinition): IntegrationOwnership => definition?.ownership ?? IntegrationOwnership.ORGANIZATION

export const integrationServices = new IntegrationServiceCatalog()

integrationServices.register({ service: IntegrationService.GMAIL, kind: IntegrationKind.EMAIL, provider: OAuthProvider.GOOGLE })
integrationServices.register({ service: IntegrationService.OUTLOOK, kind: IntegrationKind.EMAIL, provider: OAuthProvider.MICROSOFT })
integrationServices.register({ service: IntegrationService.GCALENDAR, kind: IntegrationKind.CALENDAR, provider: OAuthProvider.GOOGLE })
integrationServices.register({ service: IntegrationService.GDRIVE, kind: IntegrationKind.STORAGE, provider: OAuthProvider.GOOGLE })
