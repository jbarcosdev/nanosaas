import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { ErrorMessage, HttpStatus } from '@common/error'
import { UserProps } from '@modules/users/entities'
import { UserRepository } from '@modules/users/repositories'
import { SessionTokens } from '../helpers/session-tokens'
import { IssueSessionUseCase } from './issue-session.use-case'

export interface Params extends BaseUseCaseParams {
    userId: string
}

export type Output = SessionTokens & { user: UserProps }

export class StartUserSessionUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly userRepository = new UserRepository(),
        private readonly issueSession = new IssueSessionUseCase(),
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const user = await this.userRepository.findById(params.userId, params.scope ?? Scope.asAdmin(params.actor))
        if (!user) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })
        if (user.disabledAt) this.throwHttpError({ statusCode: HttpStatus.FORBIDDEN, errorMessage: ErrorMessage.ACCOUNT_DISABLED })

        return { ...await this.issueSession.execute({ user }), user }
    }
}
