import { Actor } from '@common/base/actor'
import { ALL_ROLES, Scope, VersionConflictError } from '@common/db'
import { ErrorMessage, HttpError, HttpStatus, reportError } from '@common/error'
import { getRoleSource } from '@common/base/role-catalog'
import { logger } from '@common/logger'
import { verifyApiKey } from '@modules/api-keys/module'
import { isApiKey } from '@modules/api-keys/helpers/api-key-secrets'
import { SessionClaims, TokenError, verifySessionToken } from '@modules/authentication/helpers/tokens'
import { MembershipResolver } from '@modules/organizations/helpers/membership-resolver'
import { UserRepository } from '@modules/users/repositories'
import { OrgRole } from '@common/db/org-role'
import { getApiKeyAccess } from './api-key-access'
import { readRequestContext } from './client-context'
import { AuthScheme, HttpHeader } from './http-status'
import { json } from './response'
import { HttpRequest, HttpResponse, Route, RouteContext } from './types'

export interface Controller {
    handle (request: HttpRequest): Promise<HttpResponse>
}

export abstract class BaseController implements Controller {
    protected abstract routes: Record<string, Route>

    protected readonly memberships = new MembershipResolver()

    protected readonly users = new UserRepository()

    async handle (request: HttpRequest): Promise<HttpResponse> {
        const route = this.routes[request.routeKey]
        if (!route) return json(HttpStatus.NOT_FOUND, { message: ErrorMessage.RESOURCE_NOT_FOUND })

        try {
            const context = this.buildContext(request)

            if (!route.public) {
                context.session = await this.sessionOf(request)
                context.actor = Actor.fromClaims({ userId: context.session.userId, sessionId: context.session.sessionId })
            }

            if (route.loadUser) context.actor = await this.loadProfile(context.actor!)

            if (route.org || route.can) {
                context.actor = await this.resolveOrganization(request, context.actor!, route.org)
                context.organization = { id: context.actor.activeOrganizationId!, role: context.actor.activeOrganizationRole!, roles: [...context.actor.activeRoles], permissions: [...context.actor.activePermissions] }

                if (route.can && !context.actor.can(...route.can)) throw new HttpError({ statusCode: HttpStatus.FORBIDDEN, errorMessage: ErrorMessage.FORBIDDEN, errorDetails: { required: route.can } })
            }

            return await route.handler(context)
        } catch (error: any) {
            return this.toResponse(error)
        }
    }

    private buildContext (request: HttpRequest): RouteContext {
        const context = {
            request,
            body: request.body,
            params: request.params,
            query: request.query,
            ip: request.ip,
            requestContext: readRequestContext(request),
        } as RouteContext

        return context
    }

    private async sessionOf (request: HttpRequest): Promise<SessionClaims> {
        const access = getApiKeyAccess()
        const token = this.bearerOf(request)

        if (access && isApiKey(token) && access.allows(request) === true) {
            const { userId, resourceId } = await verifyApiKey({ key: token, purpose: access.purpose })
            if (resourceId) throw new HttpError({ statusCode: HttpStatus.UNAUTHORIZED, errorMessage: ErrorMessage.INVALID_TOKEN })

            return { userId }
        }

        return this.authenticate(request)
    }

    private bearerOf (request: HttpRequest): string {
        const header = request.headers[HttpHeader.AUTHORIZATION] ?? ''

        return header.startsWith(AuthScheme.BEARER) ? header.slice(AuthScheme.BEARER.length) : ''
    }

    protected authenticate (request: HttpRequest) {
        const token = this.bearerOf(request)

        try {
            return verifySessionToken(token)
        } catch (error) {
            if (error instanceof TokenError) throw new HttpError({ statusCode: HttpStatus.UNAUTHORIZED, errorMessage: ErrorMessage.INVALID_TOKEN })

            throw error
        }
    }

    protected async loadProfile (actor: Actor): Promise<Actor> {
        const profile = await this.users.findById(actor.userId, Scope.self(actor))
        if (!profile) throw new HttpError({ statusCode: HttpStatus.UNAUTHORIZED, errorMessage: ErrorMessage.INVALID_TOKEN })

        return actor.withProfile(profile)
    }

    protected async resolveOrganization (request: HttpRequest, actor: Actor, allowed: OrgRole[] = ALL_ROLES): Promise<Actor> {
        const requested = request.params.orgId ?? request.headers[HttpHeader.ORGANIZATION_ID]
        const membership = await this.memberships.resolve(actor.userId, requested)

        if (!membership) throw new HttpError(requested ? { statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND } : { statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.ORGANIZATION_REQUIRED })
        if (!allowed.includes(membership.role as OrgRole)) throw new HttpError({ statusCode: HttpStatus.FORBIDDEN, errorMessage: ErrorMessage.FORBIDDEN })

        const roles = membership.roles ?? []
        const permissions = await getRoleSource().permissionsOf(String(membership.organizationId), membership.role, roles)

        return actor.withOrganization(String(membership.organizationId), membership.role as OrgRole, roles, permissions)
    }

    protected toResponse (error: any): HttpResponse {
        if (error instanceof HttpError) {
            const retryAfter = error.errorDetails?.retryAfterSeconds
            return json(error.statusCode, { message: error.errorMessage, ...(error.errorDetails ? { details: error.errorDetails } : {}) }, retryAfter ? { [HttpHeader.RETRY_AFTER]: String(retryAfter) } : {})
        }

        if (error instanceof VersionConflictError) return json(HttpStatus.CONFLICT, { message: error.message })

        logger.error({ error }, '[Controller] Unhandled error')
        void reportError(error, { source: 'http' })

        return json(HttpStatus.INTERNAL_SERVER_ERROR, { message: ErrorMessage.INTERNAL_ERROR })
    }
}
