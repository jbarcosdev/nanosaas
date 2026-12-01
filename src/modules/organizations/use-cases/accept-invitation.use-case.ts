import { profileOf } from '@modules/users/helpers/profile'
import { toOrganizationView } from '../helpers/organization-view'
import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { eventBus } from '@common/events'
import { MembershipSource, OrganizationEventType, OrganizationView } from '../entities'
import { OrganizationRepository } from '../repositories'
import { ErrorMessage, HttpStatus } from '@common/error'

export interface Params extends BaseUseCaseParams {
    payload?: { token?: string }
}

export type Output = OrganizationView

export class AcceptInvitationUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly repository = new OrganizationRepository(),
        private readonly events = eventBus,
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { actor } = params
        if (!actor?.userId) this.throwError401()

        const invitation = typeof params.payload?.token === 'string' ? await this.repository.findOpenInvitation(params.payload.token) : null
        if (!invitation) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.INVITATION_NOT_FOUND })
        const profile = await profileOf(actor)
        if (String(profile.email ?? '').toLowerCase() !== invitation.email) this.throwHttpError({ statusCode: HttpStatus.FORBIDDEN, errorMessage: ErrorMessage.INVITATION_EMAIL_MISMATCH })

        const organizationId = String(invitation.organizationId)

        await this.repository.addMember(organizationId, actor.userId, invitation.role!, invitation.roles, MembershipSource.INVITATION)
        await this.repository.markAccepted(invitation._id)
        await this.events.publish({ type: OrganizationEventType.MEMBER_ADDED, payload: { organizationId, userId: actor.userId } })

        const organization = await this.repository.findById(organizationId)

        return await toOrganizationView({ _id: organizationId, name: organization?.name, personal: organization?.personal }, invitation.role!, invitation.roles ?? [])
    }
}
