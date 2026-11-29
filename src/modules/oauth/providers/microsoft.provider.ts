import { secretManager } from '@common/utils/secret-manager'
import { OAuthProvider, OAuthService } from '../entities'
import { AuthorizationUrlParams } from './oauth-provider'
import { OAuth2Provider, ServiceScopes } from './oauth2.provider'

const TENANT = 'common'
const IDENTITY = ['openid', 'profile', 'email', 'offline_access', 'User.Read']
const CONSUMER_TENANT_ID = '9188040d-6c67-4c5b-b112-36a304b66dad'
const DOMAIN_VERIFIED_CLAIM_VALUES = [true, 'true', 1, '1']

export class MicrosoftOAuthProvider extends OAuth2Provider {
    readonly provider = OAuthProvider.MICROSOFT
    protected readonly authorizationEndpoint = `https://login.microsoftonline.com/${TENANT}/oauth2/v2.0/authorize`
    protected readonly tokenEndpoint = `https://login.microsoftonline.com/${TENANT}/oauth2/v2.0/token`

    protected readonly defaultServices: Record<string, ServiceScopes> = {
        [OAuthService.LOGIN]: { scopes: ['openid', 'profile', 'email'], required: [] },
        [OAuthService.OUTLOOK]: { scopes: [...IDENTITY, 'Mail.Read'], required: ['Mail.Read'] },
    }

    protected defaultClientId (): string {
        return secretManager.get('MS_CLIENT_ID')
    }

    protected defaultClientSecret (): string {
        return secretManager.get('MS_CLIENT_SECRET')
    }

    protected extraAuthorizationParams (_params: AuthorizationUrlParams): Record<string, string> {
        return { response_mode: 'query' }
    }

    protected profileOf (claims: Record<string, any>) {
        return { accountId: claims.oid ?? claims.sub, handle: claims.preferred_username ?? claims.email, name: claims.name, email: claims.email, emailVerified: Boolean(claims.email) && (claims.tid === CONSUMER_TENANT_ID || DOMAIN_VERIFIED_CLAIM_VALUES.includes(claims.xms_edov)) }
    }
}
