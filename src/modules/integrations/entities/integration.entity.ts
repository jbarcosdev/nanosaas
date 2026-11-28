import { BaseEntity, BaseEntityProps } from '@common/base/base.entity'
import { HttpError } from '@common/error'
import { applyExtensions, extensionsToJSON } from '@common/base/extension-registry'
import { integrationExtensions } from '../helpers/integration-extensions'
import { integrationServices } from '../helpers/service-catalog'
import { ErrorMessage, HttpStatus } from '@common/error'
import { IntegrationKind, IntegrationService } from './integration-enums'

export { IntegrationKind, IntegrationService }

export enum DeletedReason {
    USER_DISCONNECTED = 'user_disconnected',
}

export enum CredentialType {
    OAUTH2 = 'oauth2',
    API_KEY = 'api_key',
}

export enum CredentialStatus {
    VALID = 'valid',
    EXPIRED = 'expired',
    REVOKED = 'revoked',
}

export interface Credentials {
    type?: CredentialType
    status?: CredentialStatus
    refreshToken?: string
    apiKey?: string
    scopes?: string[]
    consentExpiresAt?: Date
    lastRefreshedAt?: Date
}

export interface IntegrationExtensionProps {}

export interface IntegrationExtensionValues {}

export interface IntegrationProps extends BaseEntityProps, IntegrationExtensionProps {
    service?: string
    externalAccountId?: string
    handle?: string
    deletedHandle?: string
    deletedExternalAccountId?: string
    credentials?: Credentials
    properties?: Record<string, unknown>
}

export interface Integration extends IntegrationExtensionValues {}

export class Integration extends BaseEntity {
    constructor (
        props: IntegrationProps,
        public service?: string,
        public externalAccountId?: string,
        public handle?: string,
        public deletedHandle?: string,
        public deletedExternalAccountId?: string,
        public credentials?: Credentials,
        public properties?: Record<string, unknown>,
    ) {
        super(props)
    }

    static fromJSON (json: IntegrationProps): Integration {
        const service = BaseEntity.toText(json.service)
        if (service && !integrationServices.has(service)) throw new HttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.INVALID_ENUM_VALUE, errorDetails: { value: service } })

        const integration = new Integration(
            json,
            service,
            BaseEntity.toText(json.externalAccountId),
            BaseEntity.toText(json.handle),
            BaseEntity.toText(json.deletedHandle),
            BaseEntity.toText(json.deletedExternalAccountId),
            json.credentials,
            json.properties ? { ...json.properties } : undefined,
        )
        applyExtensions(integration, json, integrationExtensions)

        return integration
    }

    toJSON (): IntegrationProps {
        return {
            ...extensionsToJSON(this, integrationExtensions),
            ...super.toJSON(),
            service: this.service,
            externalAccountId: this.externalAccountId,
            handle: this.handle,
            deletedHandle: this.deletedHandle,
            deletedExternalAccountId: this.deletedExternalAccountId,
            credentials: this.credentials,
            properties: this.properties,
        }
    }
}
