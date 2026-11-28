import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Permission } from '@common/base/permission'
import { requirePermission } from '../helpers/membership-guard'
import { toOrganizationView } from '../helpers/organization-view'
import { OrganizationView } from '../entities'
import { OrganizationRepository } from '../repositories'
import { ErrorMessage, HttpStatus } from '@common/error'

export interface Params extends BaseUseCaseParams {
    organizationId?: string
}

export type Output = OrganizationView

export class GetOrganizationUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly repository = new OrganizationRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const membership = await requirePermission(this.repository, params.organizationId, params.actor?.userId, Permission.ORGANIZATION_READ)
        const organization = await this.repository.findById(String(membership.organizationId))
        if (!organization) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })

        return await toOrganizationView(organization, membership.role, membership.roles)
    }
}
