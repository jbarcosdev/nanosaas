import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { OrgRole } from '@common/db'
import { eventBus } from '@common/events'
import { Permission } from '@common/base/permission'
import { requirePermission } from '../helpers/membership-guard'
import { OrganizationEventType } from '../entities'
import { OrganizationRepository } from '../repositories'
import { ErrorMessage, HttpStatus } from '@common/error'

export interface Params extends BaseUseCaseParams {
    organizationId?: string
}

export type Output = void

export class DeleteOrganizationUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly repository = new OrganizationRepository(),
        private readonly events = eventBus,
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const membership = await requirePermission(this.repository, params.organizationId, params.actor?.userId, Permission.ORGANIZATION_DELETE)
        const organizationId = String(membership.organizationId)
        const organization = await this.repository.findById(organizationId)
        if (organization?.source) this.throwHttpError({ statusCode: HttpStatus.CONFLICT, errorMessage: ErrorMessage.ORGANIZATION_MANAGED })
        if (organization?.personal) this.throwHttpError({ statusCode: HttpStatus.CONFLICT, errorMessage: ErrorMessage.PERSONAL_ORGANIZATION })

        if (await this.repository.countMembers(organizationId) > 1) this.throwHttpError({ statusCode: HttpStatus.CONFLICT, errorMessage: ErrorMessage.ORGANIZATION_HAS_MEMBERS })

        const { requiredErrors } = await this.events.publish({ type: OrganizationEventType.DELETED, payload: { organizationId, userId: params.actor?.userId } })
        if (requiredErrors.length) this.throwHttpError({ statusCode: HttpStatus.CONFLICT, errorMessage: ErrorMessage.ORGANIZATION_IN_USE })

        await this.repository.deleteOrganization(organizationId)
    }
}
