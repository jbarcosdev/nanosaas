import { BaseUseCase } from '@common/base/base.use-case'
import { Permission } from '@common/base/permission'
import { OrganizationRepository } from '@modules/organizations'
import { GroupProps } from '../entities'
import { OrganizationParams, organizationOf } from '../helpers/group-guard'
import { GroupRepository } from '../repositories'

export type Params = OrganizationParams

export type Output = GroupProps[]

export class ListGroupsUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly repository = new GroupRepository(),
        private readonly organizations = new OrganizationRepository(),
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const organizationId = await organizationOf(this.organizations, params, Permission.GROUPS_READ)

        return await this.repository.list(organizationId)
    }
}
