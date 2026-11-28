import { getRoleSource } from '@common/base/role-catalog'
import { OrgRole } from '@common/db'
import { OrganizationProps, OrganizationView } from '../entities'

export const toOrganizationView = async (organization: Pick<OrganizationProps, '_id' | 'name' | 'personal'>, role: OrgRole, roles: string[] = []): Promise<OrganizationView> => ({
    _id: String(organization._id),
    name: organization.name,
    role,
    roles,
    permissions: [...await getRoleSource().permissionsOf(String(organization._id), role, roles)].sort(),
    personal: organization.personal,
})
