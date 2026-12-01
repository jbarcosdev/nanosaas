import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { ErrorMessage, HttpStatus } from '@common/error'
import { eventBus } from '@common/events'
import { MembershipSource, OrganizationEventType } from '../entities'
import { OrganizationRepository } from '../repositories'
import { requireTrusted } from '../helpers/trusted-flow'

export interface Params extends BaseUseCaseParams {
    userId?: string
    email?: string
}

export interface Output {
    organizationIds: string[]
}

export class AcceptPendingInvitationsUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly repository = new OrganizationRepository(),
        private readonly events = eventBus,
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        requireTrusted(params.scope)

        const email = typeof params.email === 'string' ? params.email.trim().toLowerCase() : ''
        if (!params.userId || !email.includes('@')) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.MISSING_FIELDS })

        const organizationIds: string[] = []

        for (const invitation of await this.repository.findOpenInvitationsByEmail(email)) {
            const organizationId = String(invitation.organizationId)

            if (await this.repository.addMember(organizationId, params.userId, invitation.role!, invitation.roles, MembershipSource.INVITATION)) {
                organizationIds.push(organizationId)
                await this.events.publish({ type: OrganizationEventType.MEMBER_ADDED, payload: { organizationId, userId: params.userId } })
            }

            await this.repository.markAccepted(invitation._id)
        }

        return { organizationIds }
    }
}
