import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { OrganizationRepository } from '../repositories'

export interface Params extends BaseUseCaseParams {
    userId?: string
}

export type Output = void

export class RemoveUserMembershipsUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly repository = new OrganizationRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        if (params.userId) await this.repository.removeUserMemberships(params.userId)
    }
}
