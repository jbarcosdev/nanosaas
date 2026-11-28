import { profileOf } from '@modules/users/helpers/profile'
import { toOrganizationView } from '../helpers/organization-view'
import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { OrgRole } from '@common/db'
import { eventBus } from '@common/events'
import { OrganizationEventType, OrganizationView } from '../entities'
import { OrganizationRepository } from '../repositories'

export type Params = BaseUseCaseParams

export type Output = OrganizationView

export class EnsurePersonalOrganizationUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly repository = new OrganizationRepository(),
        private readonly events = eventBus,
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { actor } = params
        const userId = actor?.userId
        if (!userId) this.throwError401()

        const existing = await this.repository.findPersonal(userId)
        if (existing) return await toOrganizationView(existing, OrgRole.OWNER)

        const profile = await profileOf(actor)
        const name = profile.firstName || String(profile.email ?? 'My organization').split('@')[0]
        const created = await this.repository.create({ name, personal: true }, userId)
        const organizationId = String(created._id)

        await this.events.publish({ type: OrganizationEventType.CREATED, payload: { organizationId, userId } })

        return await toOrganizationView(created, OrgRole.OWNER)
    }
}
