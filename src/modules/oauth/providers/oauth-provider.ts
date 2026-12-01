import { OAuthResult } from '../entities'

export interface AuthorizationUrlParams {
    service: string
    state: string
    redirectUri: string
    codeChallenge: string
    loginHint?: string
    forceConsent?: boolean
}

export interface CodeExchangeParams {
    code: string
    service: string
    redirectUri: string
    codeVerifier: string
}

export interface RefreshedToken {
    accessToken: string
    refreshToken?: string
    expiresAt?: Date
    scopes: string[]
}

export interface OAuthProviderAdapter {
    readonly provider: string
    supports (service: string): boolean
    authorizationUrl (params: AuthorizationUrlParams): string
    exchangeCode (params: CodeExchangeParams): Promise<OAuthResult>
    refreshAccessToken (refreshToken: string): Promise<RefreshedToken>
    missingScopes (service: string, granted: string[]): string[]
}

export interface OAuthProviderSource {
    find (provider: string, appId?: string): Promise<OAuthProviderAdapter | undefined>
}

export class OAuthProviderRegistry {
    private readonly adapters = new Map<string, OAuthProviderAdapter>()
    private source?: OAuthProviderSource

    register (adapter: OAuthProviderAdapter): void {
        this.adapters.set(adapter.provider, adapter)
    }

    setSource (source?: OAuthProviderSource): void {
        this.source = source
    }

    resolve (provider: string): OAuthProviderAdapter | undefined {
        return this.adapters.get(provider)
    }

    async find (provider: string, appId?: string): Promise<OAuthProviderAdapter | undefined> {
        if (appId) return await this.source?.find(provider, appId)

        return this.adapters.get(provider) ?? await this.source?.find(provider)
    }

    clear (): void {
        this.adapters.clear()
    }
}
