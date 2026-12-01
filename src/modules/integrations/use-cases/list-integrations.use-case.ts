import { Permission } from '@common/base/permission'
import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { QueryOptions, Scope } from '@common/db'

import { IntegrationOwnership, IntegrationProps } from '../entities'
import { scopeForService } from '../helpers/integration-access'
import { integrationServices, ownershipOf } from '../helpers/service-catalog'
import { IntegrationRepository } from '../repositories'
import { ErrorMessage, HttpStatus } from '@common/error'

export interface Params extends BaseUseCaseParams {
    options?: QueryOptions
    kind?: string
    service?: string
    appId?: string
}

export interface Output {
    items: IntegrationProps[]
    hasMore: boolean
}

export class ListIntegrationsUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly integrationRepository = new IntegrationRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { kind, service, appId, actor } = params
        const { page = 1, limit = 10 } = params.options ?? {}

        if (service && !await integrationServices.resolve(service)) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.INVALID_ENUM_VALUE })

        const filters = {
            ...(kind && { service: { $in: await integrationServices.servicesByKind(kind) } }),
            ...(service && { service }),
            ...(appId && { appId }),
        }

        if (params.scope) return this.integrationRepository.findByProps(filters, { page, limit }, params.scope)

        const owner = this.integrationRepository._.parseId(actor?.userId)

        if (service) {
            const mine = ownershipOf(await integrationServices.resolve(service)) === IntegrationOwnership.USER ? { ownerId: owner } : {}

            return this.integrationRepository.findByProps({ ...filters, ...mine }, { page, limit }, await scopeForService(service, actor, Permission.INTEGRATIONS_READ))
        }

        const owned = (await integrationServices.list()).filter(definition => ownershipOf(definition) === IntegrationOwnership.USER).map(definition => definition.service)
        if (!actor?.can(Permission.INTEGRATIONS_READ) && !owned.length) Scope.allow(actor, Permission.INTEGRATIONS_READ)

        const mine = { service: { $in: owned }, ownerId: owner }
        const where = actor?.can(Permission.INTEGRATIONS_READ) ? { $or: [mine, { service: { $nin: owned } }] } : mine

        return this.integrationRepository.findByProps({ $and: [filters, where] }, { page, limit }, Scope.canView(actor))
    }
}
