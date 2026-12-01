import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { ErrorMessage, HttpStatus } from '@common/error'
import { eventBus } from '@common/events'
import { OrganizationEventType } from '../entities'
import { OrganizationRepository } from '../repositories'
import { requireTrusted } from '../helpers/trusted-flow'

export interface Params extends BaseUseCaseParams {
    organizationId?: string
}

export type Output = void

export class DeleteManagedOrganizationUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly repository = new OrganizationRepository(),
        private readonly events = eventBus,
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        requireTrusted(params.scope)

        const { organizationId } = params
        const organization = organizationId ? await this.repository.findById(organizationId) : null
        if (!organization) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })
        if (organization.personal) this.throwHttpError({ statusCode: HttpStatus.CONFLICT, errorMessage: ErrorMessage.PERSONAL_ORGANIZATION })

        const { requiredErrors } = await this.events.publish({ type: OrganizationEventType.DELETED, payload: { organizationId: organizationId! } })
        if (requiredErrors.length) this.throwHttpError({ statusCode: HttpStatus.CONFLICT, errorMessage: ErrorMessage.ORGANIZATION_IN_USE })

        await this.repository.deleteOrganization(organizationId!)
    }
}
