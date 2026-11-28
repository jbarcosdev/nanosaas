import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { QueryOptions, Scope } from '@common/db'
import { UserRepository } from '../repositories'
import { UserProps } from '../entities'

export interface Params extends BaseUseCaseParams {
    where: UserProps
    options?: QueryOptions
}

export interface Output {
    items: UserProps[]
    hasMore: boolean
}

export class ListUsersByPropsUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly userRepository = new UserRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { where, options, actor } = params
        const result = await this.userRepository.findByProps(where, options || {}, params.scope ?? Scope.asAdmin(actor))

        return { items: result?.items ?? [], hasMore: result?.hasMore ?? false }
    }
}
