import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { NotificationRepository } from '../repositories'

export type Params = BaseUseCaseParams

export interface Output {
    count: number
}

export class CountUnreadNotificationsUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly repository = new NotificationRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        return { count: await this.repository.countUnread(params.scope ?? Scope.self(params.actor)) }
    }
}
