import { ErrorMessage, HttpError, HttpStatus } from '@common/error'
import { BaseUseCaseParams } from '@common/base/base.use-case'
import { OrganizationRepository } from '@modules/organizations'
import { requirePermission } from '@modules/organizations/helpers/membership-guard'

export interface OrganizationParams extends BaseUseCaseParams {
    organizationId?: string
}

export async function organizationOf (organizations: OrganizationRepository, params: OrganizationParams, ...required: string[]): Promise<string> {
    const organizationId = params.organizationId ?? params.actor?.activeOrganizationId

    if (params.scope?.trusted) {
        if (!organizationId) throw new HttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.ORGANIZATION_REQUIRED })

        return organizationId
    }

    const membership = await requirePermission(organizations, organizationId, params.actor?.userId, ...required)

    return String(membership.organizationId)
}
