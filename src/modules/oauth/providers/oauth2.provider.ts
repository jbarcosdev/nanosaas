import jwt from 'jsonwebtoken'
import { http, RequestMethod } from '@common/helpers/http'
import { OAuthResult } from '../entities'
import { AuthorizationUrlParams, CodeExchangeParams, OAuthProviderAdapter, RefreshedToken } from './oauth-provider'

export interface ServiceScopes {
    scopes: string[]
    required: string[]
}

export interface OAuth2ProviderOptions {
    clientId?: string
    clientSecret?: string
    services?: Record<string, ServiceScopes>
}

export interface TokenResponse {
    access_token?: string
    refresh_token?: string
    expires_in?: number
    id_token?: string
    scope?: string
}

export abstract class OAuth2Provider implements OAuthProviderAdapter {
    abstract readonly provider: string
    protected abstract readonly authorizationEndpoint: string
    protected abstract readonly tokenEndpoint: string
    protected abstract readonly defaultServices: Record<string, ServiceScopes>
    protected abstract defaultClientId (): string
    protected abstract defaultClientSecret (): string
    protected abstract extraAuthorizationParams (params: AuthorizationUrlParams): Record<string, string>
    protected abstract profileOf (claims: Record<string, any>): { accountId?: string, handle?: string, name?: string, email?: string, emailVerified?: boolean, picture?: string }

    constructor (protected readonly options: OAuth2ProviderOptions = {}) {}

    protected get services (): Record<string, ServiceScopes> {
        return { ...this.defaultServices, ...this.options.services }
    }

    protected clientId (): string {
        return this.options.clientId ?? this.defaultClientId()
    }

    protected clientSecret (): string {
        return this.options.clientSecret ?? this.defaultClientSecret()
    }

    protected scopeParameter (): string {
        return 'scope'
    }

    protected tokenHeaders (): Record<string, string> {
        return { Accept: 'application/json' }
    }

    protected tokensOfCode (data: Record<string, any>): TokenResponse {
        return data
    }

    protected scopesOf (token: TokenResponse): string[] {
        return token.scope?.split(/[\s,]+/).filter(Boolean) ?? []
    }

    supports (service: string): boolean {
        return Boolean(this.services[service])
    }

    authorizationUrl (params: AuthorizationUrlParams): string {
        const { service, state, redirectUri, codeChallenge, loginHint } = params

        const query = new URLSearchParams({
            client_id: this.clientId(),
            redirect_uri: redirectUri,
            response_type: 'code',
            [this.scopeParameter()]: this.services[service].scopes.join(' '),
            state,
            code_challenge: codeChallenge,
            code_challenge_method: 'S256',
            ...(loginHint && { login_hint: loginHint }),
            ...this.extraAuthorizationParams(params),
        })

        return `${this.authorizationEndpoint}?${query.toString()}`
    }

    async exchangeCode (params: CodeExchangeParams): Promise<OAuthResult> {
        const { data: answer } = await http<Record<string, any>>(this.tokenEndpoint, {
            method: RequestMethod.POST,
            headers: this.tokenHeaders(),
            form: {
                client_id: this.clientId(),
                client_secret: this.clientSecret(),
                code: params.code,
                redirect_uri: params.redirectUri,
                grant_type: 'authorization_code',
                code_verifier: params.codeVerifier,
            },
        })

        const data = this.tokensOfCode(answer ?? {})
        const claims = (data.id_token ? jwt.decode(data.id_token) : null) as Record<string, any> | null
        const { accountId, handle, name, email, emailVerified, picture } = this.profileOf(claims ?? {})

        return {
            accountId: accountId ?? '',
            handle: handle ?? '',
            name,
            email,
            emailVerified,
            picture,
            accessToken: data.access_token ?? '',
            refreshToken: data.refresh_token,
            expiresAt: data.expires_in ? new Date(Date.now() + data.expires_in * 1000) : undefined,
            scopes: this.scopesOf(data),
        }
    }

    async refreshAccessToken (refreshToken: string): Promise<RefreshedToken> {
        const { data } = await http<TokenResponse>(this.tokenEndpoint, {
            method: RequestMethod.POST,
            headers: this.tokenHeaders(),
            form: {
                client_id: this.clientId(),
                client_secret: this.clientSecret(),
                refresh_token: refreshToken,
                grant_type: 'refresh_token',
            },
        })

        return {
            accessToken: data.access_token ?? '',
            refreshToken: data.refresh_token,
            expiresAt: data.expires_in ? new Date(Date.now() + data.expires_in * 1000) : undefined,
            scopes: this.scopesOf(data),
        }
    }

    missingScopes (service: string, granted: string[]): string[] {
        const normalized = new Set(granted.map(scope => scope.toLowerCase()))

        return (this.services[service]?.required ?? []).filter(scope => !normalized.has(scope.toLowerCase()))
    }
}
