import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { OrgRole } from '@common/db'
import { OrganizationRepository } from '../repositories'
import { ErrorMessage, HttpStatus } from '@common/error'

export interface Params extends BaseUseCaseParams {
    payload?: { token?: string }
}

export interface Output {
    organizationName: string
    email: string
    role: OrgRole
    roles: string[]
}

export class LookupInvitationUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly repository = new OrganizationRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const invitation = typeof params.payload?.token === 'string' ? await this.repository.findOpenInvitation(params.payload.token) : null
        if (!invitation) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.INVITATION_NOT_FOUND })

        const organization = await this.repository.findById(String(invitation.organizationId))

        return { organizationName: organization?.name ?? '', email: invitation.email!, role: invitation.role as OrgRole, roles: invitation.roles ?? [] }
    }
}
