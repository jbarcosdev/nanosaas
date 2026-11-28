import { Permission } from '@common/base/permission'
import { ErrorMessage, HttpStatus } from '@common/error'
import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { eventBus } from '@common/events'
import { Scope } from '@common/db'
import { ActorLike } from '@common/base/actor'

import { Integration, IntegrationProps } from '../entities'
import { IntegrationEventPayload, IntegrationEventType } from '../events/integration.events'
import { IntegrationRepository } from '../repositories'

export interface Params extends BaseUseCaseParams {
    actor: ActorLike
    payload?: IntegrationProps
}

export interface Output {
    id: string
    requiredErrors: unknown[]
}

export class CreateIntegrationUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly integrationRepository = new IntegrationRepository(),
        private readonly events = eventBus,
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { payload: integration, actor } = params
        if (!integration) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.MISSING_FIELDS })

        const created = await this.integrationRepository.create(Integration.fromJSON(integration), params.scope ?? Scope.allow(actor, Permission.INTEGRATIONS_MANAGE))
        const id = String(created._id)

        const payload: IntegrationEventPayload = { integrationId: id, ownerId: actor.userId!, organizationId: actor.activeOrganizationId, service: created.service! }
        const { errors, requiredErrors } = await this.events.publish({ type: IntegrationEventType.CREATED, payload })

        for (const error of errors) await this.reportError('Error handling the creation of an integration', { integrationId: id, service: created.service, error })

        return { id, requiredErrors }
    }
}
