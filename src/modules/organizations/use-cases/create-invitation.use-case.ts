import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { OrgRole } from '@common/db'
import { profileOf } from '@modules/users/helpers/profile'
import { Permission } from '@common/base/permission'
import { getRoleSource } from '@common/base/role-catalog'
import { EmailTemplate, getEmailProvider } from '@common/providers'
import { assertCanGrant, requirePermission } from '../helpers/membership-guard'
import { InvitationProps } from '../entities'
import { OrganizationRepository } from '../repositories'
import { ErrorMessage, HttpStatus } from '@common/error'

export interface Params extends BaseUseCaseParams {
    organizationId?: string
    payload?: { email?: string, role?: OrgRole, roles?: string[] }
    acceptUrl?: (token: string) => string
    sendEmail?: boolean
}

export interface Output {
    invitation: Omit<InvitationProps, 'tokenHash'>
    token: string
}

export class CreateInvitationUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly repository = new OrganizationRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { organizationId, acceptUrl, sendEmail } = params
        const role = params.payload?.role ?? OrgRole.MEMBER
        const productRoles = await getRoleSource().toProductRoles(organizationId, params.payload?.roles)
        const inviter = await requirePermission(this.repository, organizationId, params.actor?.userId, Permission.MEMBERS_MANAGE)

        const target = await this.repository.findById(String(inviter.organizationId))
        if (target?.personal) this.throwHttpError({ statusCode: HttpStatus.CONFLICT, errorMessage: ErrorMessage.PERSONAL_ORGANIZATION })

        const email = typeof params.payload?.email === 'string' ? params.payload.email.trim().toLowerCase() : ''
        if (!email.includes('@') || (role !== OrgRole.ADMIN && role !== OrgRole.MEMBER)) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.MISSING_FIELDS })
        if (role === OrgRole.ADMIN && !inviter.permissions.has(Permission.OWNERSHIP_MANAGE)) this.throwError403()
        await assertCanGrant(inviter, productRoles)

        const { invitation, token } = await this.repository.createInvitation(organizationId!, email, role, params.actor!.userId!, productRoles)
        const { tokenHash, ...view } = invitation

        if (sendEmail && acceptUrl) {
            const organization = await this.repository.findById(organizationId!)
            const profile = await profileOf(params.actor)

            await getEmailProvider().send({
                to: email,
                template: EmailTemplate.ORGANIZATION_INVITATION,
                language: profile.preferences?.language?.isoCode,
                data: { organizationName: organization?.name, inviterName: [profile.firstName, profile.lastName].filter(Boolean).join(' '), role, url: acceptUrl(token) },
            })
        }

        return { invitation: view, token }
    }
}
