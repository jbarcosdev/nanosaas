export { HttpStatus } from '@common/error/http-status'

export const UNKNOWN_IP = 'unknown'

export enum HttpHeader {
    AUTHORIZATION = 'authorization',
    CONTENT_TYPE = 'content-type',
    LOCATION = 'location',
    RETRY_AFTER = 'retry-after',
    ORGANIZATION_ID = 'x-organization-id',
    CLIENT_CONTEXT = 'x-client-context',
    CURRENT_SESSION = 'x-current-session',
    USER_AGENT = 'user-agent',
}

export enum ContentType {
    JSON = 'application/json',
}

export enum AuthScheme {
    BEARER = 'Bearer ',
}
