import { ErrorMessage, HttpStatus } from '@common/error'
import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Permission } from '@common/base/permission'
import { cleanAvatarUrl } from '@common/helpers'
import { requirePermission } from '../helpers/membership-guard'
import { toOrganizationView } from '../helpers/organization-view'
import { toOrganizationRecord } from '../helpers/trusted-flow'
import { OrganizationRecord, OrganizationView } from '../entities'
import { OrganizationRepository } from '../repositories'

export interface Params extends BaseUseCaseParams {
    organizationId?: string
    payload?: { avatarUrl?: string }
}

export type Output = OrganizationView | OrganizationRecord

export class SetOrganizationAvatarUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly repository = new OrganizationRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const trusted = params.scope?.trusted === true
        const membership = trusted ? undefined : await requirePermission(this.repository, params.organizationId, params.actor?.userId, Permission.ORGANIZATION_UPDATE)
        const avatarUrl = cleanAvatarUrl(params.payload?.avatarUrl)

        const organization = await this.repository.update(String(membership?.organizationId ?? params.organizationId), { avatarUrl })

        if (!organization) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })

        return membership ? await toOrganizationView(organization, membership.role, membership.roles) : toOrganizationRecord(organization)
    }
}
