import { Permission } from '@common/base/permission'
import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { eventBus } from '@common/events'

import { IntegrationEventPayload, IntegrationEventType } from '../events/integration.events'
import { resolveAccess } from '../helpers/integration-access'
import { IntegrationRepository } from '../repositories'
import { ErrorMessage, HttpStatus } from '@common/error'

export interface Params extends BaseUseCaseParams {
    id: string
}

export type Output = void

export class DeleteIntegrationUseCase extends BaseUseCase<Params, void> {
    constructor (
        private readonly integrationRepository = new IntegrationRepository(),
        private readonly events = eventBus,
    ) {
        super()
    }

    async execute (params: Params): Promise<void> {
        const { id, actor } = params
        const scope = await resolveAccess(this.integrationRepository, { id, actor, scope: params.scope }, Permission.INTEGRATIONS_MANAGE)
        const integration = await this.integrationRepository.findById(id, scope)
        if (!integration?.handle) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.INTEGRATION_NOT_FOUND })

        const payload: IntegrationEventPayload = { integrationId: id, ownerId: String(integration.ownerId), organizationId: integration.organizationId ? String(integration.organizationId) : undefined, service: integration.service! }
        const { errors } = await this.events.publish({ type: IntegrationEventType.DELETED, payload })

        for (const error of errors) await this.reportError(`Error handling the deletion of ${integration.service}`, { integrationId: id, handle: integration.handle, error })

        await this.integrationRepository.softDeleteById(id, integration, scope)
    }
}
