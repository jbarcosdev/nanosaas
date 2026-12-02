import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { ErrorMessage, HttpStatus } from '@common/error'
import { VerificationRepository } from '../repositories'

export interface Params extends BaseUseCaseParams {
    olderThan: Date
}

export type Output = number

export class PurgeVerificationsUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly repository = new VerificationRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        if (!(params.olderThan instanceof Date) || Number.isNaN(params.olderThan.getTime())) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.VALUE_MUST_BE_A_DATE })

        return await this.repository.purge(params.olderThan, params.scope ?? Scope.system('the verifications that an app no longer needs to keep'))
    }
}
