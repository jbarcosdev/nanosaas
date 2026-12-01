import { Scope } from '@common/db'
import { ErrorMessage, HttpError, HttpStatus } from '@common/error'
import { OrganizationProps, OrganizationRecord } from '../entities'
import { OrganizationRepository } from '../repositories'
import { cleanName } from './membership-guard'
import { organizationConfig } from './organization-config'

export const requireTrusted = (scope?: Scope): void => {
    if (!scope?.trusted) throw new HttpError({ statusCode: HttpStatus.FORBIDDEN, errorMessage: ErrorMessage.FORBIDDEN })
}

export const toOrganizationRecord = (organization: OrganizationProps): OrganizationRecord => ({
    _id: String(organization._id),
    name: organization.name,
    avatarUrl: organization.avatarUrl,
    personal: organization.personal,
    source: organization.source,
    externalId: organization.externalId,
    domains: organization.domains,
    createdAt: organization.createdAt as Date | undefined,
    createdBy: organization.createdBy ? String(organization.createdBy) : undefined,
})

export const assertUnique = async (repository: OrganizationRepository, candidate: { externalId?: string, domains?: string[] }, organizationId?: string): Promise<void> => {
    if (candidate.externalId) {
        const taken = await repository.findByExternalId(candidate.externalId)
        if (taken && String(taken._id) !== organizationId) throw new HttpError({ statusCode: HttpStatus.CONFLICT, errorMessage: ErrorMessage.EXTERNAL_ID_TAKEN })
    }

    for (const domain of candidate.domains ?? []) {
        const taken = await repository.findByDomain(domain)
        if (taken && String(taken._id) !== organizationId) throw new HttpError({ statusCode: HttpStatus.CONFLICT, errorMessage: ErrorMessage.DOMAIN_TAKEN, errorDetails: { domain } })
    }
}

export const cleanOrganizationName = (value: unknown): string => cleanName(value, organizationConfig.maxNameLength)
