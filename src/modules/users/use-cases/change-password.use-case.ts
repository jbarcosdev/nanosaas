import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { RevokeUserRefreshTokensUseCase } from '@modules/authentication/use-cases/revoke-user-refresh-tokens.use-case'
import { UserPassword } from '../entities/user-password.value-object'
import { UserRepository } from '../repositories'
import { ErrorMessage, HttpStatus } from '@common/error'

export interface Params extends BaseUseCaseParams {
    id: string
    password?: string
    sessionId?: string
}

export type Output = void

export class ChangePasswordUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly userRepository = new UserRepository(),
        private readonly revokeUserRefreshTokens = new RevokeUserRefreshTokensUseCase(),
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { id, password, sessionId, actor } = params

        if (!password || typeof password !== 'string') this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.PASSWORD_REQUIRED })

        const user = await this.userRepository.patchById(id, { set: { password: await UserPassword.create(password) }, unset: {} }, params.scope ?? Scope.self(actor))
        if (!user) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })

        await this.revokeUserRefreshTokens.execute({
            userId: id,
            now: new Date(),
            exceptFamilyId: actor?.userId === id ? sessionId : undefined,
        })
    }
}
