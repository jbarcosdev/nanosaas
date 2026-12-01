import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { OrganizationRecord } from '../entities'
import { OrganizationRepository } from '../repositories'
import { requireTrusted, toOrganizationRecord } from '../helpers/trusted-flow'

export type Params = BaseUseCaseParams

export type Output = OrganizationRecord[]

export class ListManagedOrganizationsUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly repository = new OrganizationRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        requireTrusted(params.scope)

        return (await this.repository.listAll()).filter(organization => !organization.personal).map(toOrganizationRecord)
    }
}
