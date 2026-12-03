import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { ErrorMessage, HttpStatus } from '@common/error'
import { UserProps } from '../entities'
import { cleanExternalId } from '../helpers/external-id'
import { UserRepository } from '../repositories'

export interface Params extends BaseUseCaseParams {
    externalId: string
}

export type Output = UserProps

export class GetUserByExternalIdUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly userRepository = new UserRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const result = await this.userRepository.findByExternalId(cleanExternalId(params.externalId), params.scope ?? Scope.asAdmin(params.actor))
        if (!result) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })

        return result
    }
}
