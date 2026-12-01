import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { OrgRole } from '@common/db'
import { Permission } from '@common/base/permission'
import { requirePermission } from '../helpers/membership-guard'
import { OrganizationRepository } from '../repositories'
import { ErrorMessage, HttpStatus } from '@common/error'

export interface Params extends BaseUseCaseParams {
    organizationId?: string
    userId?: string
    payload?: { role?: OrgRole }
}

export type Output = void

export class ChangeMemberRoleUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly repository = new OrganizationRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { organizationId, userId } = params
        const role = params.payload?.role

        if (!params.scope?.trusted) await requirePermission(this.repository, organizationId, params.actor?.userId, Permission.OWNERSHIP_MANAGE)

        if (!userId || (role !== OrgRole.ADMIN && role !== OrgRole.MEMBER)) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.MISSING_FIELDS })
        if (!await this.repository.setRole(organizationId!, userId, role)) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })
    }
}
