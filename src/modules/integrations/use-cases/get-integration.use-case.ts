import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'

import { IntegrationProps } from '../entities'
import { scopeOfPerson } from '../helpers/integration-access'
import { IntegrationRepository } from '../repositories'
import { ErrorMessage, HttpStatus } from '@common/error'

export interface Params extends BaseUseCaseParams {
    id: string
}

export type Output = IntegrationProps

export class GetIntegrationUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly integrationRepository = new IntegrationRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const scope = scopeOfPerson(params)
        const integration = await this.integrationRepository.findViewById(params.id, scope)
        if (!integration) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.INTEGRATION_NOT_FOUND })

        return integration
    }
}
