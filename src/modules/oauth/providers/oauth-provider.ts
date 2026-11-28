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

export class OAuthProviderRegistry {
    private readonly adapters = new Map<string, OAuthProviderAdapter>()

    register (adapter: OAuthProviderAdapter): void {
        this.adapters.set(adapter.provider, adapter)
    }

    resolve (provider: string): OAuthProviderAdapter | undefined {
        return this.adapters.get(provider)
    }

    clear (): void {
        this.adapters.clear()
    }
}
