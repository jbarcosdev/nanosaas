import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { cleanAvatarUrl } from '@common/helpers'
import { ErrorMessage, HttpStatus } from '@common/error'
import { Organization, OrganizationRecord } from '../entities'
import { OrganizationRepository } from '../repositories'
import { assertUnique, cleanOrganizationName, requireTrusted, toOrganizationRecord } from '../helpers/trusted-flow'

export interface Params extends BaseUseCaseParams {
    organizationId?: string
    payload?: { name?: string, externalId?: string | null, domains?: string[] | null, avatarUrl?: string | null }
}

export type Output = OrganizationRecord

export class UpdateManagedOrganizationUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly repository = new OrganizationRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        requireTrusted(params.scope)

        const { organizationId, payload } = params
        const current = organizationId ? await this.repository.findById(organizationId) : null
        if (!current) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })
        if (current.personal) this.throwHttpError({ statusCode: HttpStatus.CONFLICT, errorMessage: ErrorMessage.PERSONAL_ORGANIZATION })
        if (!payload || !['name', 'externalId', 'domains', 'avatarUrl'].some(key => key in payload)) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.MISSING_FIELDS })

        const next = Organization.fromJSON({
            name: 'name' in payload ? cleanOrganizationName(payload.name) : current.name,
            externalId: 'externalId' in payload ? payload.externalId ?? undefined : current.externalId,
            domains: 'domains' in payload ? payload.domains ?? undefined : current.domains,
        })
        await assertUnique(this.repository, next, organizationId)

        const set: Record<string, unknown> = {}
        const unset: Record<string, unknown> = {}
        if ('name' in payload) set.name = next.name
        if ('externalId' in payload) next.externalId ? set.externalId = next.externalId : unset.externalId = ''
        if ('domains' in payload) next.domains ? set.domains = next.domains : unset.domains = ''
        if ('avatarUrl' in payload) payload.avatarUrl ? set.avatarUrl = cleanAvatarUrl(payload.avatarUrl) : unset.avatarUrl = ''

        const updated = await this.repository.update(organizationId!, set, Object.keys(unset).length ? unset : undefined)
        if (!updated) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })

        return toOrganizationRecord(updated)
    }
}
