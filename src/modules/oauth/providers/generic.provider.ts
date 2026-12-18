import { http } from '@common/helpers/http'
import { OAuthResult } from '../entities'
import { CodeExchangeParams } from './oauth-provider'
import { OAuth2Provider, ServiceScopes, TokenResponse } from './oauth2.provider'

export interface GenericClaims {
    accountId?: string
    handle?: string
    name?: string
    email?: string
    emailVerified?: string
    picture?: string
}

export interface GenericOAuthProviderOptions {
    provider: string
    authorizationEndpoint: string
    tokenEndpoint: string
    clientId: string
    clientSecret: string
    services: Record<string, ServiceScopes>
    authorizationParams?: Record<string, string>
    userInfoEndpoint?: string
    claims?: GenericClaims
    scopeParameter?: string
    codeTokenPath?: string
    tokenHeaders?: Record<string, string>
}

const text = (value: unknown): string | undefined => value === undefined || value === null || value === '' ? undefined : String(value)

export class GenericOAuthProvider extends OAuth2Provider {
    readonly provider: string
    protected readonly authorizationEndpoint: string
    protected readonly tokenEndpoint: string
    protected readonly defaultServices: Record<string, ServiceScopes>

    constructor (private readonly settings: GenericOAuthProviderOptions) {
        super({ clientId: settings.clientId, clientSecret: settings.clientSecret })
        this.provider = settings.provider
        this.authorizationEndpoint = settings.authorizationEndpoint
        this.tokenEndpoint = settings.tokenEndpoint
        this.defaultServices = settings.services
    }

    protected defaultClientId (): string {
        return this.settings.clientId
    }

    protected defaultClientSecret (): string {
        return this.settings.clientSecret
    }

    protected extraAuthorizationParams (): Record<string, string> {
        return { ...this.settings.authorizationParams }
    }

    protected scopeParameter (): string {
        return this.settings.scopeParameter ?? super.scopeParameter()
    }

    protected tokenHeaders (): Record<string, string> {
        return { ...super.tokenHeaders(), ...this.settings.tokenHeaders }
    }

    protected tokensOfCode (data: Record<string, any>): TokenResponse {
        const path = this.settings.codeTokenPath
        if (!path) return super.tokensOfCode(data)

        return path.split('.').reduce<any>((node, key) => node?.[key], data) ?? {}
    }

    protected profileOf (claims: Record<string, any>) {
        const names = this.settings.claims ?? {}
        const accountId = text(claims[names.accountId ?? 'sub'])
        const email = text(claims[names.email ?? 'email'])
        const verified = claims[names.emailVerified ?? 'email_verified']

        return {
            accountId,
            handle: text(claims[names.handle ?? 'email']) ?? text(claims.preferred_username) ?? accountId,
            name: text(claims[names.name ?? 'name']),
            email,
            emailVerified: verified === true || verified === 'true',
            picture: text(claims[names.picture ?? 'picture']),
        }
    }

    async exchangeCode (params: CodeExchangeParams): Promise<OAuthResult> {
        const result = await super.exchangeCode(params)
        if (result.accountId || !this.settings.userInfoEndpoint || !result.accessToken) return result

        const { data } = await http<Record<string, any>>(this.settings.userInfoEndpoint, { headers: { Authorization: `Bearer ${result.accessToken}` } })
        const profile = this.profileOf(data ?? {})

        return { ...result, accountId: profile.accountId ?? '', handle: profile.handle ?? '', name: profile.name, email: profile.email, emailVerified: profile.emailVerified, picture: profile.picture }
    }
}
