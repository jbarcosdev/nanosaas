import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { RevokedToken, RevokedTokenProps } from '../entities'
import { RevokedTokenRepository } from '../repositories'
import { HttpStatus, ErrorMessage } from '@common/error'

export interface Params extends BaseUseCaseParams {
    payload?: Pick<RevokedTokenProps, 'jti' | 'audience' | 'subject' | 'expiresAt'>
}

export type Output = boolean

export class RevokeTokenUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly revokedTokenRepository = new RevokedTokenRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { payload, actor } = params
        const { jti, audience, subject } = payload ?? {}

        if (!jti || !audience || !subject) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.REVOKE_TOKEN_FIELDS_REQUIRED })

        const scope = params.scope ?? Scope.system('revoked tokens are checked by jti, not by owner')
        if (await this.revokedTokenRepository.findByJti(jti, scope)) return false

        try {
            await this.revokedTokenRepository.create(RevokedToken.fromJSON({ jti, audience, subject, expiresAt: payload!.expiresAt, createdBy: actor?.userId }), scope)
        } catch (error: any) {
            if (error?.code !== 11000) throw error
            return false
        }

        return true
    }
}
