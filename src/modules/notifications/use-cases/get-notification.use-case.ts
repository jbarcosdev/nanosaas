import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { ErrorMessage, HttpStatus } from '@common/error'
import { NotificationProps } from '../entities'
import { NotificationRepository } from '../repositories'

export interface Params extends BaseUseCaseParams {
    id: string
}

export type Output = NotificationProps

export class GetNotificationUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly repository = new NotificationRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const notification = await this.repository.findById(params.id, params.scope ?? Scope.self(params.actor))
        if (!notification) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })

        return notification
    }
}
