import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { AuthorizationState, callbackUri, createCodeChallenge, createCodeVerifier } from '../helpers'
import { OAuthProviderRegistry, oauthProviders } from '../providers'
import { OAuthPurposeRegistry, oauthPurposes } from '../purposes'
import { ErrorMessage, HttpStatus } from '@common/error'

export interface Params extends BaseUseCaseParams {
    provider?: string
    payload?: { purpose?: string, service?: string, appId?: string, returnPath?: string, forceConsent?: boolean }
}

export interface Output {
    authorizationUrl: string
}

const RETURN_PATH = /^\/(?!\/)[\w\-./]*$/

export class StartAuthorizationUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly authorizationState = new AuthorizationState(),
        private readonly providers: OAuthProviderRegistry = oauthProviders,
        private readonly purposes: OAuthPurposeRegistry = oauthPurposes,
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { provider, actor, requestContext } = params
        const { purpose, service, appId, returnPath, forceConsent } = params.payload ?? {}

        const adapter = typeof provider === 'string' ? await this.providers.find(provider, appId) : undefined
        if (!adapter) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.INVALID_PROVIDER })
        if (typeof service !== 'string' || !adapter.supports(service)) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.SERVICE_NOT_AVAILABLE, errorDetails: { service, provider } })

        const handler = typeof purpose === 'string' ? this.purposes.resolve(purpose) : undefined
        if (!handler) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.PURPOSE_NOT_AVAILABLE, errorDetails: { purpose } })
        if (returnPath !== undefined && !RETURN_PATH.test(returnPath)) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.INVALID_RETURN_PATH })
        if (handler.requiresUser && !actor?.userId) this.throwHttpError({ statusCode: HttpStatus.UNAUTHORIZED, errorMessage: ErrorMessage.NOT_AUTHORIZED })

        const prepared = await handler.prepare({ service, appId, returnPath, forceConsent, actor, requestContext })

        const codeVerifier = createCodeVerifier()
        const redirectUri = callbackUri(adapter.provider)
        const state = await this.authorizationState.create({ provider: adapter.provider, purpose: handler.purpose, service, ...(appId ? { appId } : {}), userId: actor?.userId, organizationId: actor?.activeOrganizationId, returnPath, redirectUri, codeVerifier, ...(requestContext?.situation && Object.keys(requestContext.situation).length ? { situation: requestContext.situation } : {}) })

        const authorizationUrl = adapter.authorizationUrl({
            service,
            state,
            redirectUri,
            codeChallenge: createCodeChallenge(codeVerifier),
            loginHint: prepared.loginHint,
            forceConsent: prepared.forceConsent,
        })

        return { authorizationUrl }
    }
}
