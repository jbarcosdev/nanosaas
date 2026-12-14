import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { ErrorMessage, HttpStatus } from '@common/error'
import { eventBus } from '@common/events'
import { ApiKeyEventPayload, ApiKeyEventType } from '../helpers/api-key-events'
import { ApiKeyRepository } from '../repositories'

export interface Params extends BaseUseCaseParams {
    id: string
}

export type Output = { id: string }

export class RevokeApiKeyUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly repository = new ApiKeyRepository(),
        private readonly now = () => new Date(),
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { actor, id } = params

        const revoked = await this.repository.revoke(id, this.now(), params.scope ?? Scope.self(actor))
        if (!revoked) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })

        await eventBus.publish<ApiKeyEventPayload>({ type: ApiKeyEventType.REVOKED, payload: { userId: String(revoked!.ownerId), apiKeyId: id, purpose: revoked!.purpose!, resourceId: revoked!.resourceId ?? undefined, name: revoked!.name! } })

        return { id }
    }
}
