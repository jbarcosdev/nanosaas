export enum ApiKeyEventType {
    CREATED = 'api_key.created',
    REVOKED = 'api_key.revoked',
}

export interface ApiKeyEventPayload {
    userId: string
    apiKeyId: string
    purpose: string
    resourceId?: string
    name: string
}
