import { toOrganizationView } from '../helpers/organization-view'
import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { omitPaths } from '@common/base/extension-registry'
import { OrgRole } from '@common/db'
import { eventBus } from '@common/events'
import { cleanName } from '../helpers/membership-guard'
import { organizationExtensions } from '../helpers/organization-extensions'
import { organizationConfig } from '../helpers/organization-config'
import { OrganizationEventType, OrganizationProps, OrganizationView } from '../entities'
import { OrganizationRepository } from '../repositories'

export interface Params extends BaseUseCaseParams {
    payload?: OrganizationProps
    personal?: boolean
}

export type Output = OrganizationView

export class CreateOrganizationUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly repository = new OrganizationRepository(),
        private readonly events = eventBus,
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const userId = params.actor?.userId
        if (!userId) this.throwError401()

        const name = cleanName(params.payload?.name, organizationConfig.maxNameLength)
        const writable = omitPaths(params.payload ?? {}, ['_id', 'ownerId', 'personal', 'source', 'externalId', 'domains', 'properties', 'createdAt', 'createdBy', ...organizationExtensions.protectedPaths()])
        const organization = await this.repository.create({ ...writable, name, personal: params.personal === true ? true : undefined }, userId)
        const organizationId = String(organization._id)

        await this.events.publish({ type: OrganizationEventType.CREATED, payload: { organizationId, userId } })

        return await toOrganizationView(organization, OrgRole.OWNER)
    }
}
