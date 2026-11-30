import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Permission } from '@common/base/permission'
import { ErrorMessage, HttpError, HttpStatus } from '@common/error'
import { OrganizationRepository } from '@modules/organizations'
import { requirePermission } from '@modules/organizations/helpers/membership-guard'
import { GroupProps } from '../entities'
import { GroupRepository } from '../repositories'

export interface Params extends BaseUseCaseParams {
    organizationId?: string
    userId?: string
}

export type Output = GroupProps[]

export class ListGroupsOfUserUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly repository = new GroupRepository(),
        private readonly organizations = new OrganizationRepository(),
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const userId = params.userId ?? params.actor?.userId
        const organizationId = params.organizationId ?? params.actor?.activeOrganizationId

        if (!userId) throw new HttpError({ statusCode: HttpStatus.UNAUTHORIZED, errorMessage: ErrorMessage.NOT_AUTHORIZED })
        if (!organizationId) throw new HttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.ORGANIZATION_REQUIRED })

        if (!params.scope?.trusted && userId !== params.actor?.userId) await requirePermission(this.organizations, organizationId, params.actor?.userId, Permission.GROUPS_READ)
        if (!await this.organizations.findMembership(organizationId, userId)) return []

        return await this.repository.listGroupsOfUser(organizationId, userId)
    }
}
