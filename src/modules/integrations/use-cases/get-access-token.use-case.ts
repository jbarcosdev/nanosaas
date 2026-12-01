import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { HttpRequestError } from '@common/helpers/http'
import { oauthProviders, OAuthProviderRegistry } from '@modules/oauth/providers'
import { CredentialStatus, CredentialType, IntegrationProps } from '../entities'
import { scopeOfPerson } from '../helpers/integration-access'
import { integrationServices } from '../helpers/service-catalog'
import { IntegrationRepository } from '../repositories'
import { ErrorMessage, HttpStatus } from '@common/error'

const INVALID_GRANT = 'invalid_grant'

export interface Params extends BaseUseCaseParams {
    id?: string
    service?: string
    appId?: string
}

export interface Output {
    accessToken: string
    expiresAt?: Date
}

export enum TokenCheck {
    OK = 'ok',
    REVOKED = 'revoked',
    FAILED = 'failed',
}

export class GetAccessTokenUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly integrationRepository = new IntegrationRepository(),
        private readonly providers: OAuthProviderRegistry = oauthProviders,
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { scope, integration } = await this.locate(params)
        const id = String(integration?._id)

        if (integration?.credentials?.type === CredentialType.API_KEY && integration.credentials.apiKey) return { accessToken: integration.credentials.apiKey }
        if (!integration?.credentials?.refreshToken && integration?.credentials?.accessToken) return { accessToken: integration.credentials.accessToken }
        if (!integration?.credentials?.refreshToken || !integration.service) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.INTEGRATION_NOT_FOUND })

        const adapter = await this.providers.find((await integrationServices.resolve(integration.service))?.provider ?? '', integration.appId)
        if (!adapter) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.INVALID_PROVIDER })

        try {
            const refreshed = await adapter.refreshAccessToken(integration.credentials.refreshToken)

            if (refreshed.refreshToken && refreshed.refreshToken !== integration.credentials.refreshToken) await this.keepRotatedRefreshToken(id, refreshed.refreshToken, integration.service, scope)

            if (integration.credentials.status !== CredentialStatus.VALID) await this.integrationRepository.markCredentials(id, CredentialStatus.VALID, scope)

            return { accessToken: refreshed.accessToken, expiresAt: refreshed.expiresAt }
        } catch (error) {
            if (this.isRevoked(error)) {
                await this.integrationRepository.markCredentials(id, CredentialStatus.REVOKED, scope)
                this.throwHttpError({ statusCode: HttpStatus.CONFLICT, errorMessage: ErrorMessage.INTEGRATION_REVOKED })
            }

            throw error
        }
    }

    private async locate (params: Params): Promise<{ scope: Scope, integration: IntegrationProps | null }> {
        const { id, service, appId, actor } = params

        if (id) {
            const scope = scopeOfPerson(params)

            return { scope, integration: await this.integrationRepository.findById(id, scope) }
        }

        const definition = service ? await integrationServices.resolve(service) : undefined
        if (!definition) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.SERVICE_NOT_AVAILABLE, errorDetails: { service } })
        if (!actor?.userId) this.throwError401()

        const scope = scopeOfPerson(params)
        const { items } = await this.integrationRepository.findByProps({ service, appId: appId ?? null, ownerId: this.integrationRepository._.parseId(actor.userId) }, { page: 1, limit: 1 }, scope)

        return { scope, integration: items[0]?._id ? await this.integrationRepository.findById(String(items[0]._id), scope) : null }
    }

    private async keepRotatedRefreshToken (id: string, refreshToken: string, service: string, scope: Scope): Promise<void> {
        try {
            await this.integrationRepository.saveRefreshToken(id, refreshToken, scope)
        } catch (error) {
            await this.reportError('Error saving the rotated refresh token of an integration', { integrationId: id, service, error })
        }
    }

    private isRevoked (error: unknown): boolean {
        return error instanceof HttpRequestError && (error.data as { error?: string } | undefined)?.error === INVALID_GRANT
    }
}
