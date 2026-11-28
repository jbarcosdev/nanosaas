import { Permission } from '@common/base/permission'
import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { BillingAccountProps } from '../entities'
import { BillingAccountRepository } from '../repositories'

export type Params = BaseUseCaseParams

export type Output = BillingAccountProps[]

export class ListBillingAccountsUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly repository = new BillingAccountRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        return this.repository.listActive(params.scope ?? Scope.allow(params.actor, Permission.BILLING_READ))
    }
}
