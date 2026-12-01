import { Permission } from '@common/base/permission'
import { HttpError, ErrorMessage } from '@common/error'
import { Scope } from '@common/db'
import { AuthorizationRequest, CompletedAuthorization, FailedAuthorization, OAuthPurpose, PreparedAuthorization } from '@modules/oauth/entities'
import { oauthPurposes, OAuthPurposeHandler } from '@modules/oauth/purposes'
import { CredentialStatus, CredentialType, IntegrationKind, IntegrationOwnership, IntegrationProps } from '../entities'
import { scopeForService } from '../helpers/integration-access'
import { integrationServices, ownershipOf } from '../helpers/service-catalog'
import { IntegrationRepository } from '../repositories'
import { CreateIntegrationUseCase } from '../use-cases/create-integration.use-case'
import { UpdateIntegrationUseCase } from '../use-cases/update-integration.use-case'
import { HttpStatus } from '@common/error'

enum ResultPage {
    SUCCESS = 'success',
    ERROR = 'error',
}

export enum LinkError {
    EMAIL_ALREADY_LINKED = 'email_already_linked',
    ACCOUNT_ALREADY_LINKED = 'account_already_linked',
    SETUP_FAILED = 'setup_failed',
}

export interface IntegrationPurposeOptions {
    appUrl: string
    returnPath?: string
    localized?: boolean
    onPrepare?: (request: AuthorizationRequest) => Promise<void>
    onCompleted?: (input: CompletedAuthorization, integrationId: string) => Promise<void>
}

export class IntegrationPurposeHandler implements OAuthPurposeHandler {
    readonly purpose = OAuthPurpose.INTEGRATION
    readonly requiresUser = true

    constructor (
        private readonly options: IntegrationPurposeOptions,
        private readonly integrationRepository = new IntegrationRepository(),
        private readonly createIntegration = new CreateIntegrationUseCase(),
        private readonly updateIntegration = new UpdateIntegrationUseCase(),
    ) {}

    async prepare (request: AuthorizationRequest): Promise<PreparedAuthorization> {
        const { actor, service, appId } = request
        const definition = await integrationServices.resolve(service)
        if (!definition) throw new HttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.SERVICE_NOT_AVAILABLE, errorDetails: { service } })

        const scope = await scopeForService(service, actor, Permission.INTEGRATIONS_MANAGE)
        const mine = ownershipOf(definition) === IntegrationOwnership.USER ? { ownerId: this.integrationRepository._.parseId(actor?.userId) } : {}
        const { items } = await this.integrationRepository.findByProps({ service: { $in: await integrationServices.siblings(service) }, appId: appId ?? null, ...mine } as any, { page: 1, limit: 1 }, scope)

        await this.options.onPrepare?.(request)

        return { loginHint: items[0]?.handle }
    }

    async complete (input: CompletedAuthorization): Promise<string> {
        const { result, state, actor } = input
        const { service, appId } = state
        const definition = await integrationServices.resolve(service)
        const isEmail = definition?.kind === IntegrationKind.EMAIL
        const base = this.baseUrl(state.returnPath, actor?.profile?.preferences?.language?.isoCode)

        const detectScope = Scope.system('detect an account already linked to another user')
        const existing = await this.integrationRepository.findByExternalAccountId(service, result.accountId, detectScope, appId) ?? await this.integrationRepository.findByHandle(result.handle, detectScope, service, appId)
        const foreign = existing && (String(existing.organizationId) !== actor!.activeOrganizationId || (ownershipOf(definition) === IntegrationOwnership.USER && String(existing.ownerId) !== actor!.userId))
        if (foreign) return this.resultUrl(base, ResultPage.ERROR, service, isEmail ? LinkError.EMAIL_ALREADY_LINKED : LinkError.ACCOUNT_ALREADY_LINKED)

        const integration: IntegrationProps = {
            service,
            ...(appId ? { appId } : {}),
            externalAccountId: result.accountId,
            handle: result.handle,
            credentials: { type: CredentialType.OAUTH2, status: CredentialStatus.VALID, refreshToken: result.refreshToken!, scopes: result.scopes, lastRefreshedAt: new Date() },
        }

        const { id, requiredErrors } = existing?._id
            ? await this.updateIntegration.execute({ actor: actor!, id: String(existing._id), payload: integration })
            : await this.createIntegration.execute({ actor: actor!, payload: integration })

        if (requiredErrors.length) return this.resultUrl(base, ResultPage.ERROR, service, LinkError.SETUP_FAILED)

        await this.options.onCompleted?.(input, id)

        return this.resultUrl(base, ResultPage.SUCCESS, service)
    }

    failure (input: FailedAuthorization): string {
        const { failure, state, actor } = input

        return this.resultUrl(this.baseUrl(state.returnPath, actor?.profile?.preferences?.language?.isoCode), ResultPage.ERROR, state.service, failure)
    }

    private baseUrl (returnPath: string | undefined, language?: string): string {
        const prefix = this.options.localized === false ? '' : `/${language || 'en'}`

        return `${this.options.appUrl.replace(/\/$/, '')}${prefix}${returnPath ?? this.options.returnPath ?? '/integrations'}`
    }

    private resultUrl (base: string, page: ResultPage, service: string, message?: string): string {
        const query = new URLSearchParams({ service, ...(message && { message }) })

        return `${base}/${page}?${query}`
    }
}

export const registerIntegrationPurpose = (options: IntegrationPurposeOptions): void => oauthPurposes.register(new IntegrationPurposeHandler(options))
