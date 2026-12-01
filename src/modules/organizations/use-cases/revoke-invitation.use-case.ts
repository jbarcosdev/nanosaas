import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Permission } from '@common/base/permission'
import { requirePermission } from '../helpers/membership-guard'
import { OrganizationRepository } from '../repositories'

export interface Params extends BaseUseCaseParams {
    organizationId?: string
    invitationId?: string
}

export type Output = void

export class RevokeInvitationUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly repository = new OrganizationRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        if (!params.scope?.trusted) await requirePermission(this.repository, params.organizationId, params.actor?.userId, Permission.MEMBERS_MANAGE)

        await this.repository.revokeInvitation(params.organizationId!, params.invitationId ?? '')
    }
}
