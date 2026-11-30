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
    groupId?: string
    payload?: { name?: string, description?: string }
}

export type Output = GroupProps

export class UpdateGroupUseCase extends BaseUseCase<Params, Output> {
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
        const current = await this.repository.findById(organizationId, groupId)
        if (!current) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })

        const set: Record<string, unknown> = {}
        const unset: Record<string, unknown> = {}

        if (params.payload?.name !== undefined) {
            const name = cleanGroupName(params.payload.name)

            if (await this.repository.isNameTaken(organizationId, name, groupId)) this.throwHttpError({ statusCode: HttpStatus.CONFLICT, errorMessage: ErrorMessage.GROUP_NAME_TAKEN })

            set.name = name
        }

        const description = cleanGroupDescription(params.payload?.description)
        if (description) set.description = description
        else if (description === '') unset.description = ''

        if (!Object.keys(set).length && !Object.keys(unset).length) return current

        const updated = await this.repository.update(organizationId, groupId, set, unset)
        await this.events.publish({ type: GroupEventType.UPDATED, payload: { organizationId, groupId } })

        return updated ?? current
    }
}
