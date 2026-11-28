import { OAuthProvider } from '@modules/oauth/entities'
import { IntegrationKind, IntegrationService } from '../entities/integration-enums'

export interface ServiceDefinition {
    service: string
    kind: string
    provider: string
}

export class IntegrationServiceCatalog {
    private readonly definitions = new Map<string, ServiceDefinition>()

    register (definition: ServiceDefinition): void {
        this.definitions.set(definition.service, definition)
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
}

export const integrationServices = new IntegrationServiceCatalog()

integrationServices.register({ service: IntegrationService.GMAIL, kind: IntegrationKind.EMAIL, provider: OAuthProvider.GOOGLE })
integrationServices.register({ service: IntegrationService.OUTLOOK, kind: IntegrationKind.EMAIL, provider: OAuthProvider.MICROSOFT })
integrationServices.register({ service: IntegrationService.GCALENDAR, kind: IntegrationKind.CALENDAR, provider: OAuthProvider.GOOGLE })
integrationServices.register({ service: IntegrationService.GDRIVE, kind: IntegrationKind.STORAGE, provider: OAuthProvider.GOOGLE })
