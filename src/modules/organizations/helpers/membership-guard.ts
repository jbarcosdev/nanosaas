import { OrgRole } from '@common/db'
import { getRoleSource } from '@common/base/role-catalog'
import { ErrorMessage, HttpError, HttpStatus } from '@common/error'
import { MembershipProps } from '../entities'
import { OrganizationRepository } from '../repositories'

export type ActiveMembership = MembershipProps & { role: OrgRole, roles: string[], permissions: Set<string> }

export async function requirePermission (repository: OrganizationRepository, organizationId: string | undefined, userId: string | undefined, ...required: string[]): Promise<ActiveMembership> {
    if (!userId) throw new HttpError({ statusCode: HttpStatus.UNAUTHORIZED, errorMessage: ErrorMessage.NOT_AUTHORIZED })

    const membership = await repository.findMembership(organizationId, userId)
    if (!membership) throw new HttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })

    const roles = membership.roles ?? []
    const permissions = await getRoleSource().permissionsOf(String(membership.organizationId), membership.role, roles)
    if (!required.every(permission => permissions.has(permission))) throw new HttpError({ statusCode: HttpStatus.FORBIDDEN, errorMessage: ErrorMessage.FORBIDDEN, errorDetails: { required } })

    return { ...membership, role: membership.role as OrgRole, roles, permissions }
}

export const assertCanGrant = async (actor: ActiveMembership, roles: string[]): Promise<void> => {
    for (const role of roles) {
        const wanted = await getRoleSource().permissionsOf(String(actor.organizationId), undefined, [role])

        if ([...wanted].some(permission => !actor.permissions.has(permission))) throw new HttpError({ statusCode: HttpStatus.FORBIDDEN, errorMessage: ErrorMessage.FORBIDDEN, errorDetails: { role } })
    }
}

export const cleanName = (value: unknown, maxLength: number): string => {
    const name = typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
    if (!name) throw new HttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.MISSING_FIELDS })

    return name
}
