import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Permission } from '@common/base/permission'
import { Scope } from '@common/db'
import { getBillingProvider } from '../providers'
import { ErrorMessage, HttpStatus } from '@common/error'

export type Params = BaseUseCaseParams

export interface Output {
    url: string
}

export class CreateBillingPortalUseCase extends BaseUseCase<Params, Output> {
    async execute (params: Params): Promise<Output> {
        const { actor } = params
        if (!actor?.userId) this.throwHttpError({ statusCode: HttpStatus.UNAUTHORIZED, errorMessage: ErrorMessage.NOT_AUTHORIZED })
        Scope.allow(actor, Permission.BILLING_MANAGE)

        return { url: await getBillingProvider().createPortalUrl(actor.activeOrganizationId!) }
    }
}
