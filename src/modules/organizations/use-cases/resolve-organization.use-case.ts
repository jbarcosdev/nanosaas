import { Actor } from '@common/base/actor'
import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { requirePermission } from '../helpers/membership-guard'
import { OrganizationRepository } from '../repositories'

export interface Params extends BaseUseCaseParams {
    organizationId?: string
}

export type Output = Actor

export class ResolveOrganizationUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly repository = new OrganizationRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { actor, organizationId } = params
        if (!actor?.userId) this.throwError401()

        const membership = await requirePermission(this.repository, organizationId, actor.userId)

        return Actor.from(actor).withOrganization(String(membership.organizationId), membership.role, membership.roles, membership.permissions)
    }
}
