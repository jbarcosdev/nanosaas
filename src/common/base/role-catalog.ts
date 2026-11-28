import { OrgRole } from '../db/org-role'
import { ErrorMessage, HttpError, HttpStatus } from '../error'
import { ALL_PERMISSIONS, Permission, permissions } from './permission'

export interface RoleDefinition {
    key: string
    permissions: string[] | typeof ALL_PERMISSIONS
    except?: string[]
}

const BASE_ROLES: RoleDefinition[] = [
    { key: OrgRole.OWNER, permissions: ALL_PERMISSIONS },
    { key: OrgRole.ADMIN, permissions: ALL_PERMISSIONS, except: [Permission.ORGANIZATION_DELETE, Permission.OWNERSHIP_MANAGE] },
    { key: OrgRole.MEMBER, permissions: [Permission.ORGANIZATION_READ, Permission.MEMBERS_READ] },
]

export class RoleCatalog {
    private readonly baseRoles = new Map<string, RoleDefinition>(BASE_ROLES.map(role => [role.key, role]))
    private readonly productRoles = new Map<string, RoleDefinition>()

    define (role: RoleDefinition): void {
        if (this.baseRoles.has(role.key)) throw new Error(`[Roles] ${role.key} is a base role and cannot be redefined`)
        if (role.permissions === ALL_PERMISSIONS) throw new Error('[Roles] A product role lists its permissions, only the base roles have all of them')

        const unknown = role.permissions.filter(permission => !permissions.has(permission))
        if (unknown.length) throw new Error(`[Roles] ${role.key} uses permissions that were not registered: ${unknown.join(', ')}`)

        this.productRoles.set(role.key, role)
    }

    isBase (key: string): boolean {
        return this.baseRoles.has(key)
    }

    isProduct (key: string): boolean {
        return this.productRoles.has(key)
    }

    listProductRoles (): RoleDefinition[] {
        return [...this.productRoles.values()]
    }

    toProductRoles (keys?: string[]): string[] {
        const unique = [...new Set(keys ?? [])]
        const unknown = unique.filter(key => !this.isProduct(key))
        if (unknown.length) throw new HttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.INVALID_ENUM_VALUE, errorDetails: { value: unknown } })

        return unique
    }

    permissionsOf (baseRole?: string, roles: string[] = []): Set<string> {
        const granted = new Set<string>()
        const definitions = [baseRole ? this.baseRoles.get(baseRole) : undefined, ...roles.map(key => this.productRoles.get(key))]

        for (const definition of definitions) {
            if (!definition) continue

            const list = definition.permissions === ALL_PERMISSIONS ? permissions.list() : definition.permissions
            for (const permission of list) if (!definition.except?.includes(permission)) granted.add(permission)
        }

        return granted
    }

    clear (): void {
        this.productRoles.clear()
    }
}

export const roles = new RoleCatalog()

export const defineRole = (role: RoleDefinition): void => roles.define(role)

export interface RoleSource {
    permissionsOf (organizationId: string | undefined, baseRole: string | undefined, roles?: string[]): Promise<Set<string>>
    toProductRoles (organizationId: string | undefined, keys?: string[]): Promise<string[]>
}

export class CodeRoleSource implements RoleSource {
    constructor (private readonly catalog: RoleCatalog = roles) {}

    async permissionsOf (_organizationId: string | undefined, baseRole: string | undefined, roleKeys: string[] = []): Promise<Set<string>> {
        return this.catalog.permissionsOf(baseRole, roleKeys)
    }

    async toProductRoles (_organizationId: string | undefined, keys?: string[]): Promise<string[]> {
        return this.catalog.toProductRoles(keys)
    }
}

let roleSource: RoleSource = new CodeRoleSource()

export function setRoleSource (source?: RoleSource): void {
    roleSource = source ?? new CodeRoleSource()
}

export const getRoleSource = (): RoleSource => roleSource
