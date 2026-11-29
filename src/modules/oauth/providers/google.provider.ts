import { secretManager } from '@common/utils/secret-manager'
import { OAuthProvider, OAuthService } from '../entities'
import { AuthorizationUrlParams } from './oauth-provider'
import { OAuth2Provider, ServiceScopes } from './oauth2.provider'

export const GMAIL_READONLY = 'https://www.googleapis.com/auth/gmail.readonly'
export const CALENDAR_EVENTS = 'https://www.googleapis.com/auth/calendar.events'
export const DRIVE_READONLY = 'https://www.googleapis.com/auth/drive.readonly'
const IDENTITY = ['openid', 'email']
const DEFAULT_PHOTO_PATH = '/default-user'

const photoOf = (value: unknown): string | undefined => {
    if (typeof value !== 'string') return undefined

    try {
        return new URL(value).pathname.includes(DEFAULT_PHOTO_PATH) ? undefined : value
    } catch {
        return undefined
    }
}

export class GoogleOAuthProvider extends OAuth2Provider {
    readonly provider = OAuthProvider.GOOGLE
    protected readonly authorizationEndpoint = 'https://accounts.google.com/o/oauth2/v2/auth'
    protected readonly tokenEndpoint = 'https://oauth2.googleapis.com/token'

    protected readonly defaultServices: Record<string, ServiceScopes> = {
        [OAuthService.LOGIN]: { scopes: [...IDENTITY, 'profile'], required: [] },
        [OAuthService.GMAIL]: { scopes: [...IDENTITY, GMAIL_READONLY], required: [GMAIL_READONLY] },
        [OAuthService.GCALENDAR]: { scopes: [...IDENTITY, CALENDAR_EVENTS], required: [CALENDAR_EVENTS] },
        [OAuthService.GDRIVE]: { scopes: [...IDENTITY, DRIVE_READONLY], required: [DRIVE_READONLY] },
    }

    protected defaultClientId (): string {
        return secretManager.get('GOOGLE_CLIENT_ID')
    }

    protected defaultClientSecret (): string {
        return secretManager.get('GOOGLE_CLIENT_SECRET')
    }

    protected extraAuthorizationParams (params: AuthorizationUrlParams): Record<string, string> {
        if (params.service === OAuthService.LOGIN) return {}

        return { access_type: 'offline', prompt: 'consent' }
    }

    protected profileOf (claims: Record<string, any>) {
        return { accountId: claims.sub, handle: claims.email, name: claims.name, email: claims.email, emailVerified: claims.email_verified === true || claims.email_verified === 'true', picture: photoOf(claims.picture) }
    }
}
