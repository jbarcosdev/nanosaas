import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { QueryOptions, Scope } from '@common/db'

import { IntegrationProps } from '../entities'
import { integrationServices } from '../helpers/service-catalog'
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

        return this.integrationRepository.findByProps(filters, { page, limit }, params.scope ?? Scope.canView(actor))
    }
}
