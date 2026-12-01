import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Permission } from '@common/base/permission'
import { requirePermission } from '../helpers/membership-guard'
import { MemberView } from '../entities'
import { OrganizationRepository } from '../repositories'

export interface Params extends BaseUseCaseParams {
    organizationId?: string
}

export type Output = MemberView[]

export class ListMembersUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly repository = new OrganizationRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        if (!params.scope?.trusted) await requirePermission(this.repository, params.organizationId, params.actor?.userId, Permission.MEMBERS_READ)

        return await this.repository.listMembers(params.organizationId!)
    }
}
