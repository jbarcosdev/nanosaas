import { toOrganizationView } from '../helpers/organization-view'
import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { getPersonalOrganization } from '@common/config'
import { OrganizationView } from '../entities'
import { OrganizationRepository } from '../repositories'
import { EnsurePersonalOrganizationUseCase } from './ensure-personal-organization.use-case'

export type Params = BaseUseCaseParams

export type Output = OrganizationView[]

export class ListOrganizationsUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly repository = new OrganizationRepository(),
        private readonly ensurePersonal = new EnsurePersonalOrganizationUseCase(),
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const userId = params.actor?.userId
        if (!userId) this.throwError401()

        let organizations = await this.repository.listForUser(userId)

        if (getPersonalOrganization() && !organizations.some(organization => organization.personal)) {
            await this.ensurePersonal.execute(params)
            organizations = await this.repository.listForUser(userId)
        }

        return Promise.all(organizations.map(organization => toOrganizationView(organization, organization.role, organization.roles)))
    }
}
