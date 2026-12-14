import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { ErrorMessage, HttpStatus } from '@common/error'
import { ApiKeyRepository } from '../repositories'

export interface Params extends BaseUseCaseParams {
    userId?: string
    purpose?: string
    resourceId?: string
}

export type Output = { revoked: number }

export class RevokeApiKeysUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly repository = new ApiKeyRepository(),
        private readonly now = () => new Date(),
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { actor, userId, purpose, resourceId } = params

        const scope = params.scope ?? Scope.self(actor)
        if (scope.trusted && !userId && !resourceId) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.MISSING_FIELDS, errorDetails: { fields: ['userId', 'resourceId'] } })
        if (userId && !this.repository._.parseId(userId)) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.INVALID_OBJECT_ID, errorDetails: { id: userId } })

        return { revoked: await this.repository.revokeMany({ ownerId: scope.trusted ? userId : undefined, purpose, resourceId }, this.now(), scope) }
    }
}
