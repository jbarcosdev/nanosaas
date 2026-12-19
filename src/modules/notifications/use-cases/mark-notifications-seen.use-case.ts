import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { NotificationRepository } from '../repositories'

export interface Params extends BaseUseCaseParams {
    ids?: string[]
}

export interface Output {
    updated: number
}

export class MarkNotificationsSeenUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly repository = new NotificationRepository(),
        private readonly now = () => new Date(),
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        return { updated: await this.repository.markSeen(params.ids, this.now(), params.scope ?? Scope.self(params.actor)) }
    }
}
