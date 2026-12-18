import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { QueryOptions, Scope } from '@common/db'
import { NotificationProps } from '../entities'
import { NotificationRepository } from '../repositories'

export interface Params extends BaseUseCaseParams {
    options?: QueryOptions
    unreadOnly?: boolean
}

export interface Output {
    items: NotificationProps[]
    hasMore: boolean
}

export class ListNotificationsUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly repository = new NotificationRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { page = 1, limit = 20 } = params.options ?? {}

        return this.repository.findByOwner(Boolean(params.unreadOnly), { page, limit, sortBy: { createdAt: -1 } }, params.scope ?? Scope.self(params.actor))
    }
}
