export enum Permission {
    ORGANIZATION_READ = 'organization.read',
    ORGANIZATION_UPDATE = 'organization.update',
    ORGANIZATION_DELETE = 'organization.delete',
    OWNERSHIP_MANAGE = 'ownership.manage',
    MEMBERS_READ = 'members.read',
    MEMBERS_MANAGE = 'members.manage',
    GROUPS_READ = 'groups.read',
    GROUPS_MANAGE = 'groups.manage',
    BILLING_READ = 'billing.read',
    BILLING_MANAGE = 'billing.manage',
    INTEGRATIONS_READ = 'integrations.read',
    INTEGRATIONS_MANAGE = 'integrations.manage',
    ACTIVITIES_READ = 'activities.read',
}

export const ALL_PERMISSIONS = '*'

export class PermissionCatalog {
    private readonly permissions = new Set<string>(Object.values(Permission))

    register (...permissions: string[]): void {
        for (const permission of permissions) this.permissions.add(permission)
    }

    has (permission: string): boolean {
        return this.permissions.has(permission)
    }

    list (): string[] {
        return [...this.permissions]
    }
}

export const permissions = new PermissionCatalog()
