import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { OrgRole } from '@common/db'
import { Permission } from '@common/base/permission'
import { eventBus } from '@common/events'
import { requirePermission } from '../helpers/membership-guard'
import { OrganizationEventType } from '../entities'
import { OrganizationRepository } from '../repositories'
import { ErrorMessage, HttpStatus } from '@common/error'

export interface Params extends BaseUseCaseParams {
    organizationId?: string
    userId?: string
}

export type Output = void

export class RemoveMemberUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly repository = new OrganizationRepository(),
        private readonly events = eventBus,
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { organizationId, userId } = params
        const trusted = params.scope?.trusted === true
        const remover = trusted ? undefined : await requirePermission(this.repository, organizationId, params.actor?.userId)
        const isSelf = !trusted && userId === params.actor?.userId

        if (!userId) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.MISSING_FIELDS })
        if (remover && !isSelf && !remover.permissions.has(Permission.MEMBERS_MANAGE)) this.throwError403()

        const target = await this.repository.findMembership(organizationId, userId)
        if (!target) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })
        if (target.role === OrgRole.OWNER) this.throwHttpError({ statusCode: HttpStatus.CONFLICT, errorMessage: ErrorMessage.OWNER_CANNOT_LEAVE })
        if (remover && target.role === OrgRole.ADMIN && remover.role !== OrgRole.OWNER && !isSelf) this.throwError403()

        await this.repository.removeMember(organizationId!, userId)
        await this.events.publish({ type: OrganizationEventType.MEMBER_REMOVED, payload: { organizationId: organizationId!, userId } })
    }
}
