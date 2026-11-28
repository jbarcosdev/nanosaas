import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { UserRepository } from '../repositories'
import { User, UserProps } from '../entities'
import { ErrorMessage, HttpStatus } from '@common/error'

export interface Params extends BaseUseCaseParams {
    id: string
    payload?: UserProps
}

export type Output = UserProps

export class UpdateUserUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly userRepository = new UserRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { payload, id, actor } = params

        if (!payload || Object.keys(payload).length === 0) {
            throw new Error('Payload is required for updating user')
        }

        if ('password' in payload) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.PASSWORD_CANNOT_BE_CHANGED })

        const user = await User.create({ ...payload, _id: id })

        this.logger.info({ userId: id }, '[Users] Updating user')

        const result = await this.userRepository.update(user, params.scope ?? Scope.self(actor))

        if (!result) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })

        return result
    }
}
