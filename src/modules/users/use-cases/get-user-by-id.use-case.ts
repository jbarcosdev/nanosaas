import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { UserRepository } from '../repositories'
import { UserProps } from '../entities'
import { ErrorMessage, HttpStatus } from '@common/error'

export interface Params extends BaseUseCaseParams {
    id: string
}

export type Output = UserProps | null

export class GetUserByIdUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly userRepository = new UserRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { id, actor } = params
        const result = await this.userRepository.findById(id, params.scope ?? Scope.self(actor))
        if (!result) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })

        return result
    }
}
