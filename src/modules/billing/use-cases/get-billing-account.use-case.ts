import { Permission } from '@common/base/permission'
import { randomUUID } from 'node:crypto'
import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { ErrorMessage, HttpStatus } from '@common/error'
import { accountKeyOf, BillingAccount, BillingAccountProps, BillingAccountStatus, BillingResource } from '../entities'
import { BillingAccountRepository } from '../repositories'

export interface Params extends BaseUseCaseParams {
    resource?: BillingResource
    create?: boolean
}

export type Output = BillingAccountProps

export class GetBillingAccountUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly repository = new BillingAccountRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { actor, resource, create = true } = params
        if (!actor?.userId) this.throwHttpError({ statusCode: HttpStatus.UNAUTHORIZED, errorMessage: ErrorMessage.NOT_AUTHORIZED })
        if (resource && (!resource.type || !resource.id)) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.MISSING_FIELDS })

        const scope = params.scope ?? Scope.allow(actor, Permission.BILLING_MANAGE)
        const scopeKey = accountKeyOf(resource)
        const existing = await this.repository.findActive(scope, scopeKey)
        if (existing) return existing
        if (!create) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.BILLING_ACCOUNT_NOT_FOUND })

        try {
            const account = await this.repository.create(BillingAccount.fromJSON({ billingId: randomUUID(), status: BillingAccountStatus.ACTIVE, scopeKey, resourceType: resource?.type, resourceId: resource?.id }), scope)

            return account.toJSON()
        } catch (error: any) {
            if (error?.code !== 11000) throw error

            return (await this.repository.findActive(scope, scopeKey))!
        }
    }
}
