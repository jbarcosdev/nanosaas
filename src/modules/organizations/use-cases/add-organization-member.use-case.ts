import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Permission } from '@common/base/permission'
import { getRoleSource } from '@common/base/role-catalog'
import { OrgRole } from '@common/db'
import { eventBus } from '@common/events'
import { assertCanGrant, requirePermission } from '../helpers/membership-guard'
import { OrganizationEventType } from '../entities'
import { OrganizationRepository } from '../repositories'
import { ErrorMessage, HttpStatus } from '@common/error'

export interface Params extends BaseUseCaseParams {
    organizationId?: string
    userId?: string
    payload?: { role?: OrgRole, roles?: string[], source?: string }
}

export interface Output {
    added: boolean
}

export class AddOrganizationMemberUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly repository = new OrganizationRepository(),
        private readonly events = eventBus,
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { organizationId, userId } = params
        const role = params.payload?.role ?? OrgRole.MEMBER
        const trusted = params.scope?.trusted === true

        if (!organizationId || !userId || (role !== OrgRole.ADMIN && role !== OrgRole.MEMBER)) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.MISSING_FIELDS })

        const productRoles = await getRoleSource().toProductRoles(organizationId, params.payload?.roles)

        if (!trusted) {
            const adder = await requirePermission(this.repository, organizationId, params.actor?.userId, Permission.MEMBERS_MANAGE)

            if (role === OrgRole.ADMIN && !adder.permissions.has(Permission.OWNERSHIP_MANAGE)) this.throwError403()
            await assertCanGrant(adder, productRoles)
        }

        const organization = await this.repository.findById(organizationId)
        if (!organization) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })
        if (organization.personal) this.throwHttpError({ statusCode: HttpStatus.CONFLICT, errorMessage: ErrorMessage.PERSONAL_ORGANIZATION })

        const added = await this.repository.addMember(organizationId, userId, role, productRoles, trusted ? params.payload?.source : undefined)
        if (added) await this.events.publish({ type: OrganizationEventType.MEMBER_ADDED, payload: { organizationId, userId } })

        return { added }
    }
}
