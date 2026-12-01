import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { ErrorMessage, HttpStatus } from '@common/error'
import { OrganizationRecord } from '../entities'
import { OrganizationRepository } from '../repositories'
import { requireTrusted, toOrganizationRecord } from '../helpers/trusted-flow'

export interface Params extends BaseUseCaseParams {
    organizationId?: string
}

export type Output = OrganizationRecord

export class GetManagedOrganizationUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly repository = new OrganizationRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        requireTrusted(params.scope)

        const organization = params.organizationId ? await this.repository.findById(params.organizationId) : null
        if (!organization) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })

        return toOrganizationRecord(organization)
    }
}
