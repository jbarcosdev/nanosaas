export enum OrgRole {
    OWNER = 'owner',
    ADMIN = 'admin',
    MEMBER = 'member',
}

export const MANAGER_ROLES: OrgRole[] = [OrgRole.OWNER, OrgRole.ADMIN]

export const ALL_ROLES: OrgRole[] = [OrgRole.OWNER, OrgRole.ADMIN, OrgRole.MEMBER]
