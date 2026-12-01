import { ActorLike } from '@common/base/actor'
import { RequestContext, Situation } from '@common/base/request-context'

export enum OAuthProvider {
    GOOGLE = 'google',
    MICROSOFT = 'microsoft',
    GITHUB = 'github',
}

export enum OAuthPurpose {
    INTEGRATION = 'integration',
    LOGIN = 'login',
}

export enum OAuthService {
    LOGIN = 'login',
    GMAIL = 'gmail',
    GCALENDAR = 'gcalendar',
    GDRIVE = 'gdrive',
    OUTLOOK = 'outlook',
}

export enum OAuthFailure {
    INVALID_REQUEST = 'invalid_request',
    AUTH_ERROR = 'auth_error',
    ACCESS_DENIED = 'access_denied',
    MISSING_SCOPES = 'missing_scopes',
    EMAIL_NOT_VERIFIED = 'email_not_verified',
    NOT_ALLOWED = 'not_allowed',
    ACCOUNT_DISABLED = 'account_disabled',
    FAILED = 'link_failed',
}

export enum OAuthEventType {
    CALLBACK_FAILED = 'oauth.callback_failed',
}

export interface OAuthEventPayload {
    provider: string
    service: string
    error: unknown
    userId?: string
}

export interface OAuthResult {
    accountId: string
    handle: string
    name?: string
    email?: string
    emailVerified?: boolean
    picture?: string
    accessToken: string
    refreshToken?: string
    expiresAt?: Date
    scopes: string[]
}

export interface OAuthState {
    provider: string
    purpose: string
    service: string
    appId?: string
    userId?: string
    organizationId?: string
    returnPath?: string
    redirectUri: string
    codeVerifier: string
    situation?: Situation
    expiresAt: number
}

export interface AuthorizationRequest {
    service: string
    appId?: string
    returnPath?: string
    forceConsent?: boolean
    actor?: ActorLike
    requestContext?: RequestContext
}

export interface PreparedAuthorization {
    loginHint?: string
    forceConsent?: boolean
}

export interface CompletedAuthorization {
    result: OAuthResult
    state: OAuthState
    actor?: ActorLike
    requestContext?: RequestContext
}

export interface FailedAuthorization {
    failure: OAuthFailure
    state: OAuthState
    actor?: ActorLike
}
