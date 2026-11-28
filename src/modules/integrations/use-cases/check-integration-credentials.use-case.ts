import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { HttpError } from '@common/error'
import { GetAccessTokenUseCase, TokenCheck } from './get-access-token.use-case'
import { ErrorMessage } from '@common/error'

export interface Params extends BaseUseCaseParams {
    id: string
}

export type Output = TokenCheck

export class CheckIntegrationCredentialsUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly getAccessToken = new GetAccessTokenUseCase()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        try {
            await this.getAccessToken.execute(params)

            return TokenCheck.OK
        } catch (error) {
            return error instanceof HttpError && error.errorMessage === ErrorMessage.INTEGRATION_REVOKED ? TokenCheck.REVOKED : TokenCheck.FAILED
        }
    }
}
