import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { ErrorMessage, HttpStatus } from '@common/error'
import { UserProps } from '../entities'
import { UserRepository } from '../repositories'

export interface Params extends BaseUseCaseParams {
    id: string
}

export type Output = UserProps

export class RemoveUserAvatarUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly userRepository = new UserRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { id, actor, scope } = params

        if (!scope?.trusted && actor?.userId !== id) this.throwHttpError({ statusCode: actor?.userId ? HttpStatus.FORBIDDEN : HttpStatus.UNAUTHORIZED, errorMessage: actor?.userId ? ErrorMessage.FORBIDDEN : ErrorMessage.NOT_AUTHORIZED })

        const updated = await this.userRepository.patchById(id, { set: {}, unset: { avatarUrl: '' } }, Scope.system('avatar: the user or a trusted flow removes the avatar of an account'))

        if (!updated) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })

        return updated
    }
}
