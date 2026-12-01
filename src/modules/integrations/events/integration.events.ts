export enum IntegrationEventType {
    CREATED = 'integration.created',
    UPDATED = 'integration.updated',
    DELETED = 'integration.deleted',
}

export interface IntegrationEventPayload {
    integrationId: string
    ownerId: string
    service: string
    appId?: string
    credentialsChanged?: boolean
}
