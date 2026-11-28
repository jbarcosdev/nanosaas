import { Permission } from '@common/base/permission'
import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { QueryOptions, Scope } from '@common/db'
import { ActivityProps } from '../entities'
import { ActivityRepository } from '../repositories'

export interface Params extends BaseUseCaseParams {
    options?: QueryOptions
    type?: string
}

export interface Output {
    items: ActivityProps[]
    hasMore: boolean
}

export class ListActivitiesUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly repository = new ActivityRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { page = 1, limit = 20 } = params.options ?? {}

        return this.repository.findByProps({ ...(params.type && { type: params.type }) }, { page, limit, sortBy: { createdAt: -1 } }, params.scope ?? Scope.allow(params.actor, Permission.ACTIVITIES_READ))
    }
}
