import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { OrganizationRecord } from '../entities'
import { OrganizationRepository } from '../repositories'
import { cleanDomains } from '../helpers/domains'
import { requireTrusted, toOrganizationRecord } from '../helpers/trusted-flow'

export interface Params extends BaseUseCaseParams {
    domain?: string
}

export type Output = OrganizationRecord | null

export class FindOrganizationByDomainUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly repository = new OrganizationRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        requireTrusted(params.scope)

        const domain = cleanDomains([params.domain])?.[0]
        const organization = domain ? await this.repository.findByDomain(domain) : null

        return organization ? toOrganizationRecord(organization) : null
    }
}
