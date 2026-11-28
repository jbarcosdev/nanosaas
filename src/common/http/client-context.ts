import { CurrentSession } from '@common/base/current-session'
import { RequestContext } from '@common/base/request-context'
import { HttpHeader, UNKNOWN_IP } from './http-status'
import { HttpRequest } from './types'

type Source = Pick<HttpRequest, 'headers' | 'path' | 'ip' | 'requestId' | 'method'>

const headerOf = (request: Source): string => request.headers[HttpHeader.CLIENT_CONTEXT] || request.headers[HttpHeader.CURRENT_SESSION] || ''

export const readRequestContext = (request: Source): RequestContext => RequestContext.fromHeader(headerOf(request), {
    id: request.requestId,
    method: request.method,
    path: request.path,
    ip: request.ip === UNKNOWN_IP ? undefined : request.ip,
    userAgent: request.headers[HttpHeader.USER_AGENT],
})

/** @deprecated Use readRequestContext. Removed in 0.3.0. */
export const readCurrentSession = (request: Source): CurrentSession => CurrentSession.fromJSON(readRequestContext(request).toLegacy())
