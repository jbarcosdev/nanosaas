import { Permission } from '@common/base/permission'
import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { flattenObject } from '@common/base/utils'
import { eventBus } from '@common/events'
import { ActorLike } from '@common/base/actor'

import { IntegrationProps } from '../entities'
import { IntegrationEventPayload, IntegrationEventType } from '../events/integration.events'
import { resolveAccess } from '../helpers/integration-access'
import { IntegrationRepository } from '../repositories'
import { ErrorMessage, HttpStatus } from '@common/error'

export interface Params extends BaseUseCaseParams {
    actor: ActorLike
    id: string
    payload?: IntegrationProps
}

export interface Output {
    id: string
    requiredErrors: unknown[]
}

export class UpdateIntegrationUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly integrationRepository = new IntegrationRepository(),
        private readonly events = eventBus,
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { id, payload: changes, actor } = params
        if (!changes) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.MISSING_FIELDS })
        const scope = await resolveAccess(this.integrationRepository, { id, actor, scope: params.scope }, Permission.INTEGRATIONS_MANAGE)

        const set = Object.fromEntries(Object.entries(flattenObject(changes)).filter(([path, value]) => value !== undefined && path !== 'appId'))
        const updated = await this.integrationRepository.patchById(id, { set, unset: {} }, scope)
        if (!updated) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.INTEGRATION_NOT_FOUND })

        const payload: IntegrationEventPayload = { integrationId: id, ownerId: String(updated.ownerId), organizationId: updated.organizationId ? String(updated.organizationId) : undefined, service: updated.service!, appId: updated.appId, credentialsChanged: changes.credentials !== undefined }
        const { errors, requiredErrors } = await this.events.publish({ type: IntegrationEventType.UPDATED, payload })

        for (const error of errors) await this.reportError('Error handling the update of an integration', { integrationId: id, service: updated.service, error })

        return { id, requiredErrors }
    }
}
