import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { ErrorMessage, HttpStatus } from '@common/error'
import { UserProps } from '../entities'
import { UserRepository } from '../repositories'

export interface Params extends BaseUseCaseParams {
    id: string
}

export type Output = UserProps

export class DisableUserUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly userRepository = new UserRepository(),
        private readonly now = () => new Date(),
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { id, actor } = params
        if (!id) throw new Error('Missing id')

        const scope = params.scope ?? Scope.asAdmin(actor)
        const current = await this.userRepository.findById(id, scope)
        if (!current) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })
        if (current.disabledAt) return current

        const updated = await this.userRepository.patchById(id, { set: { disabledAt: this.now() }, unset: {} }, scope)
        if (!updated) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })

        return updated
    }
}
