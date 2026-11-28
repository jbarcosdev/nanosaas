import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Actor } from '@common/base/actor'
import { profileOf } from '@modules/users/helpers/profile'
import { ChangePasswordUseCase } from '@modules/users/use-cases/change-password.use-case'
import { PASSWORD_RESET_AUDIENCE, TokenError, verifyToken } from '../helpers/tokens'
import { RevokeTokenUseCase } from './revoke-token.use-case'
import { HttpStatus, ErrorMessage } from '@common/error'

export interface Params extends BaseUseCaseParams {
    token?: string
    password?: string
}

export type Output = void

export class ResetPasswordUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly changePassword = new ChangePasswordUseCase(),
        private readonly revokeToken = new RevokeTokenUseCase(),
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { token, password } = params

        if (!password || typeof password !== 'string') this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.PASSWORD_REQUIRED })

        const claims = this.readToken(token)
        const candidate = Actor.fromClaims({ userId: claims.sub })
        const user = claims.jti ? await profileOf(candidate).then(profile => candidate.withProfile(profile), () => undefined) : undefined
        if (!user?.userId) this.throwError401()

        const isFirstUse = await this.revokeToken.execute({
            payload: { jti: claims.jti, audience: PASSWORD_RESET_AUDIENCE, subject: user.userId, expiresAt: claims.expiresAt },
        })
        if (!isFirstUse) this.throwError401()

        await this.changePassword.execute({ id: user.userId, password, actor: user })
    }

    private readToken (token?: string) {
        try {
            return verifyToken(token, PASSWORD_RESET_AUDIENCE)
        } catch (error) {
            if (error instanceof TokenError) this.throwError401()
            throw error
        }
    }
}
