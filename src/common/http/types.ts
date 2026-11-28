import { SessionClaims } from '@modules/authentication/helpers/tokens'
import { Actor, ActorLike } from '@common/base/actor'
import { CurrentSession } from '@common/base/current-session'
import { RequestContext } from '@common/base/request-context'
import { OrgRole } from '@common/db/org-role'

export interface HttpRequest {
    routeKey: string
    method: string
    path: string
    headers: Record<string, string | undefined>
    query: Record<string, string | undefined>
    params: Record<string, string | undefined>
    body: Record<string, any>
    rawBody: string
    ip: string
    requestId?: string
}

export interface HttpResponse {
    statusCode: number
    headers?: Record<string, string>
    body?: string
}

export interface RouteContext {
    request: HttpRequest
    body: Record<string, any>
    params: Record<string, string | undefined>
    query: Record<string, string | undefined>
    ip: string
    session?: SessionClaims
    requestContext: RequestContext
    actor?: Actor
    /** @deprecated Use requestContext. Removed in 0.3.0. */
    currentSession: CurrentSession
    /** @deprecated Use actor. Removed in 0.3.0. */
    currentUser?: ActorLike
    organization?: { id: string, role: OrgRole, roles: string[], permissions: string[] }
}

export type RouteHandler = (context: RouteContext) => Promise<HttpResponse>

export interface Route {
    handler: RouteHandler
    public?: boolean
    org?: OrgRole[]
    can?: string[]
    loadUser?: boolean
}
