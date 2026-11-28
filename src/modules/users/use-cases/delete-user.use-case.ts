import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { UserRepository } from '../repositories'
import { UserProps } from '../entities'
import { ErrorMessage, HttpStatus } from '@common/error'

export interface Params extends BaseUseCaseParams {
    id: string
    hardDelete?: boolean
    accountDeletionReason?: string
}

export type Output = UserProps | { deletedCount: number }

export class DeleteUserUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly userRepository = new UserRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { id, hardDelete, accountDeletionReason, actor } = params
        if (!id) throw new Error('Missing id')

        if (hardDelete) {
            const result = await this.userRepository.deleteById(id, params.scope ?? Scope.asAdmin(actor))
            return { deletedCount: result }
        }

        const result = await this.userRepository.softDeleteById(id, params.scope ?? Scope.self(actor), accountDeletionReason)
        if (!result) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })

        return result
    }
}
