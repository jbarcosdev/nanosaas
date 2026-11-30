import { BaseUseCase } from '@common/base/base.use-case'
import { Permission } from '@common/base/permission'
import { ErrorMessage, HttpStatus } from '@common/error'
import { eventBus } from '@common/events'
import { OrganizationRepository } from '@modules/organizations'
import { GroupEventType } from '../entities'
import { OrganizationParams, organizationOf } from '../helpers/group-guard'
import { GroupRepository } from '../repositories'

export interface Params extends OrganizationParams {
    groupId?: string
    userId?: string
}

export type Output = void

export class AddGroupMemberUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly repository = new GroupRepository(),
        private readonly organizations = new OrganizationRepository(),
        private readonly events = eventBus,
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const organizationId = await organizationOf(this.organizations, params, Permission.GROUPS_MANAGE)
        const { groupId, userId } = params

        if (!userId) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.MISSING_FIELDS })
        if (!await this.repository.findById(organizationId, groupId!)) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })
        if (!await this.organizations.findMembership(organizationId, userId)) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })

        await this.repository.addMember(organizationId, groupId!, userId)
        await this.events.publish({ type: GroupEventType.MEMBER_ADDED, payload: { organizationId, groupId: groupId!, userId } })
    }
}
