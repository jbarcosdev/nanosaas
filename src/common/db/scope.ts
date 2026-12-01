import { Viewer } from '../base/share'
import { HttpError } from '../error'
import { ALL_ROLES, MANAGER_ROLES, OrgRole } from './org-role'
import { ErrorMessage, HttpStatus } from '@common/error'

export interface ScopeUser {
    userId?: string
    activeOrganizationId?: string
    activeOrganizationRole?: OrgRole
    activePermissions?: ReadonlySet<string>
    isAdmin (): boolean
}

export enum ScopeKind {
    VIEW = 'view',
    EDIT = 'edit',
    MANAGE = 'manage',
    ALLOW = 'allow',
    SELF = 'self',
    ADMIN = 'admin',
    SYSTEM = 'system',
}

export class Scope {
    private constructor (
        readonly kind: ScopeKind,
        readonly userId?: string,
        readonly reason?: string,
        readonly organizationId?: string,
        readonly viewer?: Viewer,
    ) {}

    get trusted (): boolean {
        return this.kind === ScopeKind.ADMIN || this.kind === ScopeKind.SYSTEM
    }

    withViewer (viewer: Viewer): Scope {
        return this.trusted ? this : new Scope(this.kind, this.userId, this.reason, this.organizationId, viewer)
    }

    static canView (user?: ScopeUser): Scope {
        return Scope.forUser(ScopeKind.VIEW, user, ALL_ROLES)
    }

    static canEdit (user?: ScopeUser): Scope {
        return Scope.forUser(ScopeKind.EDIT, user, ALL_ROLES)
    }

    static canManage (user?: ScopeUser): Scope {
        return Scope.forUser(ScopeKind.MANAGE, user, MANAGER_ROLES)
    }

    static self (user: ScopeUser | undefined): Scope {
        return new Scope(ScopeKind.SELF, Scope.requireUserId(user))
    }

    static allow (user: ScopeUser | undefined, ...required: string[]): Scope {
        const userId = Scope.requireUserId(user)
        if (!user?.activeOrganizationId) throw new HttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.ORGANIZATION_REQUIRED })
        if (!required.length || !required.every(permission => user.activePermissions?.has(permission))) throw new HttpError({ statusCode: HttpStatus.FORBIDDEN, errorMessage: ErrorMessage.FORBIDDEN, errorDetails: { required } })

        return new Scope(ScopeKind.ALLOW, userId, undefined, user.activeOrganizationId)
    }

    static asAdmin (user?: ScopeUser, options: { organizationId?: string } = {}): Scope {
        const userId = Scope.requireUserId(user)
        if (!user?.isAdmin()) throw new HttpError({ statusCode: HttpStatus.FORBIDDEN, errorMessage: ErrorMessage.FORBIDDEN })
        return new Scope(ScopeKind.ADMIN, userId, undefined, options.organizationId)
    }

    static system (reason: string): Scope {
        if (!reason?.trim()) throw new Error('[Scope] A reason is required for a system scope')
        return new Scope(ScopeKind.SYSTEM, undefined, reason)
    }

    private static forUser (kind: ScopeKind, user: ScopeUser | undefined, allowedRoles: OrgRole[]): Scope {
        const userId = Scope.requireUserId(user)
        if (!user?.activeOrganizationId) return new Scope(kind, userId)

        if (!user.activeOrganizationRole || !allowedRoles.includes(user.activeOrganizationRole)) throw new HttpError({ statusCode: HttpStatus.FORBIDDEN, errorMessage: ErrorMessage.FORBIDDEN })

        return new Scope(kind, userId, undefined, user.activeOrganizationId)
    }

    private static requireUserId (user?: ScopeUser): string {
        if (!user?.userId) throw new HttpError({ statusCode: HttpStatus.UNAUTHORIZED, errorMessage: ErrorMessage.NOT_AUTHORIZED })
        return user.userId
    }
}
