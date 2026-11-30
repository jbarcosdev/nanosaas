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
}

export type Output = void

export class DeleteGroupUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly repository = new GroupRepository(),
        private readonly organizations = new OrganizationRepository(),
        private readonly events = eventBus,
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const organizationId = await organizationOf(this.organizations, params, Permission.GROUPS_MANAGE)
        const groupId = params.groupId!

        if (!await this.repository.findById(organizationId, groupId)) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })

        await this.repository.remove(organizationId, groupId)
        await this.events.publish({ type: GroupEventType.DELETED, payload: { organizationId, groupId } })
    }
}
