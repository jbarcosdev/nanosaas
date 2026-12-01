import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Permission } from '@common/base/permission'
import { getRoleSource } from '@common/base/role-catalog'
import { OrgRole } from '@common/db'
import { ErrorMessage, HttpStatus } from '@common/error'
import { eventBus } from '@common/events'
import { assertCanGrant, requirePermission } from '../helpers/membership-guard'
import { OrganizationEventType } from '../entities'
import { OrganizationRepository } from '../repositories'

export interface Params extends BaseUseCaseParams {
    organizationId?: string
    userId?: string
    payload?: { roles?: string[] }
}

export type Output = { roles: string[] }

export class AssignMemberRolesUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly repository = new OrganizationRepository(),
        private readonly events = eventBus,
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { organizationId, userId } = params
        const actor = params.scope?.trusted ? undefined : await requirePermission(this.repository, organizationId, params.actor?.userId, Permission.MEMBERS_MANAGE)

        if (!userId || !Array.isArray(params.payload?.roles)) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.MISSING_FIELDS })
        const roles = await getRoleSource().toProductRoles(organizationId, params.payload.roles)

        const target = await this.repository.findMembership(organizationId, userId)
        if (!target) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })
        if (target.role === OrgRole.OWNER) this.throwHttpError({ statusCode: HttpStatus.CONFLICT, errorMessage: ErrorMessage.OWNER_CANNOT_LEAVE })
        if (actor && target.role === OrgRole.ADMIN && !actor.permissions.has(Permission.OWNERSHIP_MANAGE)) this.throwError403()

        if (actor) await assertCanGrant(actor, roles.filter(role => !(target.roles ?? []).includes(role)))

        await this.repository.setRoles(organizationId!, userId, roles)
        await this.events.publish({ type: OrganizationEventType.MEMBER_ROLES_CHANGED, payload: { organizationId: organizationId!, userId } })

        return { roles }
    }
}
