import { UserRole } from '@modules/users/helpers/user-roles'
import { OrgRole } from '../db/org-role'
import { ScopeUser } from '../db/scope'
import { roles as roleCatalog } from './role-catalog'

export interface ActorProfile {
    _id?: unknown
    email?: string
    firstName?: string
    lastName?: string
    role?: string
    createdAt?: Date | string
    disabledAt?: Date | string
    preferences?: Record<string, any>
}

export interface ActorLike extends ScopeUser {
    readonly userId?: string
    readonly activeOrganizationId?: string
    readonly activeOrganizationRole?: OrgRole
    readonly activeRoles: readonly string[]
    readonly activePermissions: ReadonlySet<string>
    readonly profile?: ActorProfile
    can (...required: string[]): boolean
}

export interface ActorClaims {
    userId: string
    sessionId?: string
}

export class Actor implements ActorLike {
    private constructor (
        readonly userId: string,
        readonly sessionId?: string,
        readonly activeOrganizationId?: string,
        readonly activeOrganizationRole?: OrgRole,
        readonly activeRoles: readonly string[] = [],
        readonly activePermissions: ReadonlySet<string> = new Set(),
        readonly profile?: ActorProfile,
    ) {}

    static fromClaims (claims: ActorClaims): Actor {
        return new Actor(claims.userId, claims.sessionId)
    }

    static from (source: ActorLike): Actor {
        if (source instanceof Actor) return source

        return new Actor(source.userId!, undefined, source.activeOrganizationId, source.activeOrganizationRole, [...source.activeRoles], new Set(source.activePermissions), source.profile)
    }

    withOrganization (organizationId: string, role: OrgRole, roles: string[] = [], permissions?: ReadonlySet<string>): Actor {
        return new Actor(this.userId, this.sessionId, organizationId, role, [...roles], permissions ?? roleCatalog.permissionsOf(role, roles), this.profile)
    }

    withProfile (profile: ActorProfile): Actor {
        return new Actor(this.userId, this.sessionId, this.activeOrganizationId, this.activeOrganizationRole, this.activeRoles, this.activePermissions, profile)
    }

    can (...required: string[]): boolean {
        return required.length > 0 && required.every(permission => this.activePermissions.has(permission))
    }

    isAdmin (): boolean {
        return this.profile?.role === UserRole.ADMIN
    }
}
