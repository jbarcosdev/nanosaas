import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { UserRepository } from '../repositories'
import { User, UserProps } from '../entities'

export interface Params extends BaseUseCaseParams {
    payload?: UserProps
}

export type Output = UserProps

export class CreateUserUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly userRepository = new UserRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { payload, actor } = params
        if (!payload?.email) throw new Error('[Create User] email param is required')
        if (!payload?.password) throw new Error('[Create User] password param is required')

        const user = await User.create(payload)

        await this.userRepository.create(user, params.scope ?? Scope.self(actor))

        const { password, ...rest } = user.toJSON()

        return rest
    }
}
