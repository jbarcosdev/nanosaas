import { ActorLike } from '@common/base/actor'
import { Scope } from '@common/db'
import { ErrorMessage, HttpError, HttpStatus } from '@common/error'
import { IntegrationOwnership } from '../entities'
import { IntegrationRepository } from '../repositories'
import { integrationServices, ownershipOf } from './service-catalog'

export interface AccessParams {
    id: string
    actor?: ActorLike
    scope?: Scope
}

export async function scopeForService (service: string | undefined, actor: ActorLike | undefined, permission: string): Promise<Scope> {
    const definition = service ? await integrationServices.resolve(service) : undefined

    return ownershipOf(definition) === IntegrationOwnership.USER ? Scope.canEdit(actor) : Scope.allow(actor, permission)
}

export async function resolveAccess (repository: IntegrationRepository, params: AccessParams, permission: string): Promise<Scope> {
    if (params.scope) return params.scope

    const probe = await repository.findViewById(params.id, Scope.canView(params.actor))
    if (!probe) throw new HttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.INTEGRATION_NOT_FOUND })

    const definition = probe.service ? await integrationServices.resolve(probe.service) : undefined
    if (ownershipOf(definition) === IntegrationOwnership.ORGANIZATION) return Scope.allow(params.actor, permission)
    if (String(probe.ownerId) !== params.actor?.userId) throw new HttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.INTEGRATION_NOT_FOUND })

    return Scope.canEdit(params.actor)
}
