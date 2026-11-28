import { randomUUID } from 'node:crypto'
import { ActorLike } from '@common/base/actor'
import { ErrorMessage, HttpError, HttpStatus } from '@common/error'
import { signToken, TokenClaims, TokenError, verifyToken } from './tokens'

export interface DelegationRule {
    permission: string
    scope: string
}

export interface DelegatedClaims {
    userId: string
    organizationId?: string
    roles: string[]
    scopes: string[]
    expiresAt?: Date
}

export class DelegatedActor {
    constructor (private readonly claims: DelegatedClaims) {}

    get userId (): string {
        return this.claims.userId
    }

    get organizationId (): string | undefined {
        return this.claims.organizationId
    }

    get scopes (): string[] {
        return this.claims.scopes
    }

    isAdmin (): boolean {
        return true
    }

    has (scope: string): boolean {
        return this.claims.scopes.includes(scope)
    }

    require (...scopes: string[]): void {
        if (!scopes.every(scope => this.has(scope))) throw new HttpError({ statusCode: HttpStatus.FORBIDDEN, errorMessage: ErrorMessage.FORBIDDEN, errorDetails: { required: scopes } })
    }
}

export interface IssueDelegatedTokenParams {
    actor: ActorLike
    audience: string
    rules: DelegationRule[]
    expiresIn?: string | number
}

export const DEFAULT_DELEGATED_TOKEN_TTL = '10m'

export function issueDelegatedToken (params: IssueDelegatedTokenParams): { token: string, expiresAt?: Date, scopes: string[] } {
    const { actor, audience, rules, expiresIn = DEFAULT_DELEGATED_TOKEN_TTL } = params
    if (!actor.userId) throw new HttpError({ statusCode: HttpStatus.UNAUTHORIZED, errorMessage: ErrorMessage.NOT_AUTHORIZED })

    const scopes = [...new Set(rules.filter(rule => actor.can(rule.permission)).map(rule => rule.scope))]
    if (!scopes.length) throw new HttpError({ statusCode: HttpStatus.FORBIDDEN, errorMessage: ErrorMessage.FORBIDDEN, errorDetails: { required: rules.map(rule => rule.permission) } })

    const { token, expiresAt } = signToken({
        audience,
        subject: actor.userId,
        expiresIn,
        jti: randomUUID(),
        claims: { scopes, org: actor.activeOrganizationId, roles: [actor.activeOrganizationRole, ...actor.activeRoles].filter(Boolean) },
    })

    return { token, expiresAt, scopes }
}

export function verifyDelegatedToken (token: unknown, audience: string): DelegatedActor {
    let claims: TokenClaims
    try {
        claims = verifyToken(token, audience)
    } catch (error) {
        if (error instanceof TokenError) throw new HttpError({ statusCode: HttpStatus.UNAUTHORIZED, errorMessage: ErrorMessage.INVALID_TOKEN })

        throw error
    }

    const scopes = Array.isArray(claims.scopes) ? claims.scopes.filter((scope): scope is string => typeof scope === 'string') : []

    return new DelegatedActor({
        userId: claims.sub,
        organizationId: typeof claims.org === 'string' ? claims.org : undefined,
        roles: Array.isArray(claims.roles) ? claims.roles.filter((role): role is string => typeof role === 'string') : [],
        scopes,
        expiresAt: claims.expiresAt,
    })
}
