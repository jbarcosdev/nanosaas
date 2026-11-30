import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { GroupRepository } from '../repositories'

export interface Params extends BaseUseCaseParams {
    userId?: string
}

export type Output = void

export class RemoveUserGroupsUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly repository = new GroupRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        if (params.userId) await this.repository.removeUser(params.userId)
    }
}
