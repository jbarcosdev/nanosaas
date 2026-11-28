import { Permission } from '@common/base/permission'
import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { HttpRequestError } from '@common/helpers/http'
import { oauthProviders, OAuthProviderRegistry } from '@modules/oauth/providers'
import { CredentialStatus } from '../entities'
import { integrationServices } from '../helpers/service-catalog'
import { IntegrationRepository } from '../repositories'
import { ErrorMessage, HttpStatus } from '@common/error'

const INVALID_GRANT = 'invalid_grant'

export interface Params extends BaseUseCaseParams {
    id: string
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
        const scope = params.scope ?? Scope.allow(params.actor, Permission.INTEGRATIONS_MANAGE)
        const integration = await this.integrationRepository.findById(params.id, scope)
        if (!integration?.credentials?.refreshToken || !integration.service) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.INTEGRATION_NOT_FOUND })

        const adapter = this.providers.resolve(integrationServices.providerOf(integration.service) ?? '')
        if (!adapter) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.INVALID_PROVIDER })

        try {
            const refreshed = await adapter.refreshAccessToken(integration.credentials.refreshToken)

            if (integration.credentials.status !== CredentialStatus.VALID) await this.integrationRepository.markCredentials(params.id, CredentialStatus.VALID, scope)

            return { accessToken: refreshed.accessToken, expiresAt: refreshed.expiresAt }
        } catch (error) {
            if (this.isRevoked(error)) {
                await this.integrationRepository.markCredentials(params.id, CredentialStatus.REVOKED, scope)
                this.throwHttpError({ statusCode: HttpStatus.CONFLICT, errorMessage: ErrorMessage.INTEGRATION_REVOKED })
            }

            throw error
        }
    }

    private isRevoked (error: unknown): boolean {
        return error instanceof HttpRequestError && (error.data as { error?: string } | undefined)?.error === INVALID_GRANT
    }
}
