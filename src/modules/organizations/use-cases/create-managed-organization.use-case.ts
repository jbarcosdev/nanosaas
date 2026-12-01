import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { eventBus } from '@common/events'
import { Organization, OrganizationEventType, OrganizationRecord } from '../entities'
import { OrganizationRepository } from '../repositories'
import { assertUnique, cleanOrganizationName, requireTrusted, toOrganizationRecord } from '../helpers/trusted-flow'

export interface Params extends BaseUseCaseParams {
    payload?: { name?: string, source?: string, externalId?: string, domains?: string[] }
    createdBy?: string
}

export type Output = OrganizationRecord

export class CreateManagedOrganizationUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly repository = new OrganizationRepository(),
        private readonly events = eventBus,
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        requireTrusted(params.scope)

        const { source, externalId, domains } = params.payload ?? {}
        const organization = Organization.fromJSON({ name: cleanOrganizationName(params.payload?.name), source, externalId, domains })
        await assertUnique(this.repository, organization)

        const created = await this.repository.createWithoutOwner(organization.toJSON(), params.createdBy)
        await this.events.publish({ type: OrganizationEventType.CREATED, payload: { organizationId: String(created._id) } })

        return toOrganizationRecord(created)
    }
}
