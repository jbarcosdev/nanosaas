import { secretManager } from '@common/utils/secret-manager'
import { http, RequestMethod } from '@common/helpers/http'
import { OAuthProvider, OAuthResult, OAuthService } from '../entities'
import { AuthorizationUrlParams, CodeExchangeParams } from './oauth-provider'
import { OAuth2Provider, ServiceScopes, TokenResponse } from './oauth2.provider'

const API = 'https://api.github.com'
const API_HEADERS = { Accept: 'application/vnd.github+json', 'User-Agent': 'nanosaas' }

interface GitHubUser {
    id: number
    login: string
    name?: string | null
    avatar_url?: string
}

interface GitHubEmail {
    email: string
    primary: boolean
    verified: boolean
}

export class GitHubOAuthProvider extends OAuth2Provider {
    readonly provider = OAuthProvider.GITHUB
    protected readonly authorizationEndpoint = 'https://github.com/login/oauth/authorize'
    protected readonly tokenEndpoint = 'https://github.com/login/oauth/access_token'

    protected readonly defaultServices: Record<string, ServiceScopes> = {
        [OAuthService.LOGIN]: { scopes: ['read:user', 'user:email'], required: [] },
    }

    protected defaultClientId (): string {
        return secretManager.get('GITHUB_CLIENT_ID')
    }

    protected defaultClientSecret (): string {
        return secretManager.get('GITHUB_CLIENT_SECRET')
    }

    protected extraAuthorizationParams (_params: AuthorizationUrlParams): Record<string, string> {
        return {}
    }

    protected profileOf (_claims: Record<string, any>) {
        return {}
    }

    async exchangeCode (params: CodeExchangeParams): Promise<OAuthResult> {
        const { data } = await http<TokenResponse & { error?: string }>(this.tokenEndpoint, {
            method: RequestMethod.POST,
            headers: { Accept: 'application/json' },
            form: {
                client_id: this.clientId(),
                client_secret: this.clientSecret(),
                code: params.code,
                redirect_uri: params.redirectUri,
                code_verifier: params.codeVerifier,
            },
        })

        if (!data.access_token) throw new Error(`GitHub did not return an access token: ${data.error ?? 'unknown'}`)

        const headers = { ...API_HEADERS, Authorization: `Bearer ${data.access_token}` }
        const { data: user } = await http<GitHubUser>(`${API}/user`, { headers })
        const { data: emails } = await http<GitHubEmail[]>(`${API}/user/emails`, { headers })
        const primary = emails.find(item => item.primary)

        return {
            accountId: String(user.id),
            handle: user.login,
            name: user.name ?? user.login,
            email: primary?.email,
            emailVerified: primary?.verified === true,
            picture: user.avatar_url || undefined,
            accessToken: data.access_token,
            refreshToken: data.refresh_token,
            expiresAt: data.expires_in ? new Date(Date.now() + data.expires_in * 1000) : undefined,
            scopes: data.scope?.split(',').filter(Boolean) ?? [],
        }
    }
}
