import { BaseUseCase } from '@common/base/base.use-case'
import { Permission } from '@common/base/permission'
import { ErrorMessage, HttpStatus } from '@common/error'
import { OrganizationRepository } from '@modules/organizations'
import { GroupMemberView } from '../entities'
import { OrganizationParams, organizationOf } from '../helpers/group-guard'
import { GroupRepository } from '../repositories'

export interface Params extends OrganizationParams {
    groupId?: string
}

export type Output = GroupMemberView[]

export class ListGroupMembersUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly repository = new GroupRepository(),
        private readonly organizations = new OrganizationRepository(),
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const organizationId = await organizationOf(this.organizations, params, Permission.GROUPS_READ)

        if (!await this.repository.findById(organizationId, params.groupId!)) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })

        return await this.repository.listMembers(organizationId, params.groupId!)
    }
}
