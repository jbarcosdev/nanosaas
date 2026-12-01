import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Actor, ActorLike } from '@common/base/actor'
import { RequestContext } from '@common/base/request-context'
import { eventBus } from '@common/events'
import { ResolveOrganizationUseCase } from '@modules/organizations/use-cases/resolve-organization.use-case'
import { profileOf } from '@modules/users/helpers/profile'
import { UserRepository } from '@modules/users/repositories'
import { OAuthEventPayload, OAuthEventType, OAuthFailure, OAuthResult, OAuthState } from '../entities'
import { AuthorizationState } from '../helpers'
import { OAuthProviderRegistry, oauthProviders } from '../providers'
import { OAuthPurposeRegistry, oauthPurposes } from '../purposes'
import { ErrorMessage, HttpError, HttpStatus } from '@common/error'

export interface Params extends BaseUseCaseParams {
    provider?: string
    code?: string
    state?: string
    error?: string
}

export class CompleteAuthorizationUseCase extends BaseUseCase<Params, string> {
    constructor (
        private readonly authorizationState = new AuthorizationState(),
        private readonly providers: OAuthProviderRegistry = oauthProviders,
        private readonly purposes: OAuthPurposeRegistry = oauthPurposes,
        private readonly events = eventBus,
        private readonly resolveOrganization = new ResolveOrganizationUseCase(),
        private readonly users = new UserRepository(),
    ) {
        super()
    }

    async execute (params: Params): Promise<string> {
        const { provider, code, state, error } = params

        if (typeof provider !== 'string') this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })

        const oauthState = await this.authorizationState.consume(state, provider)
        if (!oauthState && !await this.providers.find(provider)) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })
        if (!oauthState) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.INVALID_TOKEN })

        const adapter = await this.providers.find(provider, oauthState.appId)
        if (!adapter) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })

        const requestContext = params.requestContext?.situation?.timezone || !oauthState.situation ? params.requestContext : RequestContext.fromJSON({ situation: oauthState.situation })

        const handler = this.purposes.resolve(oauthState.purpose)
        if (!handler) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.PURPOSE_NOT_AVAILABLE, errorDetails: { purpose: oauthState.purpose } })

        const actor = await this.actorOf(oauthState)
        if (handler.requiresUser && !actor) this.throwError401(requestContext?.toJSON())

        const fail = (failure: OAuthFailure) => handler.failure({ failure, state: oauthState, actor })

        if (error) return fail(error === OAuthFailure.ACCESS_DENIED ? OAuthFailure.ACCESS_DENIED : OAuthFailure.AUTH_ERROR)
        if (!code) return fail(OAuthFailure.AUTH_ERROR)

        try {
            const result = await adapter.exchangeCode({ code, service: oauthState.service, redirectUri: oauthState.redirectUri, codeVerifier: oauthState.codeVerifier })

            const failure = this.validate(adapter.missingScopes(oauthState.service, result.scopes), result, handler.requiresRefreshToken !== false)
            if (failure) return fail(failure)

            return await handler.complete({ result, state: oauthState, actor, requestContext })
        } catch (caught) {
            await this.events.publish<OAuthEventPayload>({ type: OAuthEventType.CALLBACK_FAILED, payload: { provider: adapter.provider, service: oauthState.service, error: caught, userId: actor?.userId } })

            return fail(OAuthFailure.FAILED)
        }
    }

    private async actorOf (state: OAuthState): Promise<ActorLike | undefined> {
        if (!state.userId) return undefined

        try {
            const base = Actor.fromClaims({ userId: state.userId })
            const withProfile = base.withProfile(await profileOf(base, this.users))

            return state.organizationId ? await this.resolveOrganization.execute({ actor: withProfile, organizationId: state.organizationId }) : withProfile
        } catch (error) {
            if (error instanceof HttpError) return undefined

            throw error
        }
    }

    private validate (missingScopes: string[], result: OAuthResult, requiresRefreshToken: boolean): OAuthFailure | undefined {
        if (!result.accountId || !result.handle || !result.accessToken) return OAuthFailure.AUTH_ERROR
        if (requiresRefreshToken && !result.refreshToken && result.expiresAt) return OAuthFailure.AUTH_ERROR
        if (missingScopes.length) return OAuthFailure.MISSING_SCOPES

        return undefined
    }
}
