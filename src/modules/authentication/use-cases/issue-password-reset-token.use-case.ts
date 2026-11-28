import { randomUUID } from 'node:crypto'
import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { UserProps } from '@modules/users/entities'
import { UserRepository } from '@modules/users/repositories'
import { authConfig } from '../helpers/auth-config'
import { PASSWORD_RESET_AUDIENCE, signToken } from '../helpers/tokens'
import { ErrorMessage, HttpStatus } from '@common/error'

export interface Params extends BaseUseCaseParams {
    payload?: { email?: string }
}

export type Output = { token: string, expiresAt?: Date, user: UserProps } | null

export class IssuePasswordResetTokenUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly userRepository = new UserRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const email = params.payload?.email
        if (typeof email !== 'string' || !email) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.MISSING_FIELDS })

        const user = await this.userRepository.findByEmailWithPassword(email, params.scope ?? Scope.system('password reset: the user is not known before the token is issued'))
        if (!user) return null

        const { token, expiresAt } = signToken({ audience: PASSWORD_RESET_AUDIENCE, subject: String(user._id), expiresIn: authConfig.passwordResetTtl, jti: randomUUID() })
        const { password: _password, ...userWithoutPassword } = user.toJSON()

        return { token, expiresAt, user: userWithoutPassword }
    }
}
