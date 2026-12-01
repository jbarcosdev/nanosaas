import { ErrorMessage, HttpStatus } from '@common/error'
import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { omitPaths } from '@common/base/extension-registry'
import { toPatch } from '@common/base/utils'
import { Permission } from '@common/base/permission'
import { cleanName, requirePermission } from '../helpers/membership-guard'
import { toOrganizationView } from '../helpers/organization-view'
import { organizationConfig } from '../helpers/organization-config'
import { organizationExtensions } from '../helpers/organization-extensions'
import { OrganizationProps, OrganizationView, Organization } from '../entities'
import { OrganizationRepository } from '../repositories'

export interface Params extends BaseUseCaseParams {
    organizationId?: string
    payload?: OrganizationProps
}

export type Output = OrganizationView

export class UpdateOrganizationUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly repository = new OrganizationRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const membership = await requirePermission(this.repository, params.organizationId, params.actor?.userId, Permission.ORGANIZATION_UPDATE)
        const current = await this.repository.findById(String(membership.organizationId))
        if (current?.source) this.throwHttpError({ statusCode: HttpStatus.CONFLICT, errorMessage: ErrorMessage.ORGANIZATION_MANAGED })

        const writable = omitPaths(params.payload ?? {}, ['_id', '__v', 'ownerId', 'organizationId', 'avatarUrl', 'personal', 'source', 'externalId', 'domains', 'properties', 'createdAt', 'createdBy', 'updatedAt', 'updatedBy', 'deletedAt', 'deletedBy', ...organizationExtensions.protectedPaths()])
        const name = 'name' in writable ? cleanName(writable.name, organizationConfig.maxNameLength) : undefined
        const { set, unset } = toPatch(Organization.fromJSON({ ...writable, ...(name ? { name } : {}) }).toJSON())

        if (!Object.keys(set).length && !Object.keys(unset).length) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.MISSING_FIELDS })

        const organization = await this.repository.update(String(membership.organizationId), set)
        if (!organization) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })

        return await toOrganizationView(organization, membership.role, membership.roles)
    }
}
