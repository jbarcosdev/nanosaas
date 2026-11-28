import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Permission } from '@common/base/permission'
import { Scope } from '@common/db'
import { ErrorMessage, HttpStatus } from '@common/error'
import { BillingResource } from '../entities'
import { getBillingProvider } from '../providers'
import { GetBillingAccountUseCase } from './get-billing-account.use-case'

export interface Params extends BaseUseCaseParams {
    payload?: { productKey?: string, successUrl?: string, returnUrl?: string, metadata?: Record<string, string>, resource?: BillingResource }
}

export interface Output {
    id: string
    url: string
    billingId: string
}

export class StartCheckoutUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly getAccount = new GetBillingAccountUseCase()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { actor } = params
        const { productKey, successUrl, returnUrl, metadata, resource } = params.payload ?? {}
        if (!actor?.userId) this.throwHttpError({ statusCode: HttpStatus.UNAUTHORIZED, errorMessage: ErrorMessage.NOT_AUTHORIZED })
        Scope.allow(actor, Permission.BILLING_MANAGE)
        if (!productKey || !successUrl || !returnUrl) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.MISSING_FIELDS })

        const account = await this.getAccount.execute({ actor, resource })
        const checkout = await getBillingProvider().createCheckout({ productKey, customerId: actor.activeOrganizationId!, successUrl, returnUrl, metadata: { ...metadata, billingId: account.billingId! } })

        return { ...checkout, billingId: account.billingId! }
    }
}
