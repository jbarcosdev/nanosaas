import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { ErrorMessage, HttpStatus } from '@common/error'
import { UserProps } from '../entities'
import { UserRepository } from '../repositories'

export interface Params extends BaseUseCaseParams {
    id: string
}

export type Output = UserProps

export class EnableUserUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly userRepository = new UserRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { id, actor } = params
        if (!id) throw new Error('Missing id')

        const updated = await this.userRepository.patchById(id, { set: {}, unset: { disabledAt: '' } }, params.scope ?? Scope.asAdmin(actor))
        if (!updated) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })

        return updated
    }
}
