import { BaseUseCase } from '@common/base/base.use-case'
import { Permission } from '@common/base/permission'
import { ErrorMessage, HttpStatus } from '@common/error'
import { eventBus } from '@common/events'
import { OrganizationRepository } from '@modules/organizations'
import { GroupEventType, GroupProps } from '../entities'
import { cleanGroupDescription, cleanGroupName } from '../helpers/group-payload'
import { OrganizationParams, organizationOf } from '../helpers/group-guard'
import { GroupRepository } from '../repositories'

export interface Params extends OrganizationParams {
    payload?: { name?: string, description?: string }
}

export type Output = GroupProps

export class CreateGroupUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly repository = new GroupRepository(),
        private readonly organizations = new OrganizationRepository(),
        private readonly events = eventBus,
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const organizationId = await organizationOf(this.organizations, params, Permission.GROUPS_MANAGE)
        const name = cleanGroupName(params.payload?.name)
        const description = cleanGroupDescription(params.payload?.description) || undefined

        if (await this.repository.isNameTaken(organizationId, name)) this.throwHttpError({ statusCode: HttpStatus.CONFLICT, errorMessage: ErrorMessage.GROUP_NAME_TAKEN })

        const group = await this.repository.create(organizationId, { name, description }, params.actor?.userId)
        await this.events.publish({ type: GroupEventType.CREATED, payload: { organizationId, groupId: String(group._id) } })

        return group
    }
}
