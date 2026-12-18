import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { ErrorMessage, HttpStatus } from '@common/error'
import { NotificationRepository } from '../repositories'

export interface Params extends BaseUseCaseParams {
    id: string
}

export interface Output {
    id: string
}

export class DismissNotificationUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly repository = new NotificationRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const dismissed = await this.repository.dismiss(params.id, params.scope ?? Scope.self(params.actor))
        if (!dismissed) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })

        return { id: params.id }
    }
}
