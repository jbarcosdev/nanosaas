import { Permission } from '@common/base/permission'
import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { QueryOptions, Scope } from '@common/db'
import { BillingTransactionProps } from '../entities'
import { BillingTransactionRepository } from '../repositories'

export interface Params extends BaseUseCaseParams {
    options?: QueryOptions
}

export interface Output {
    items: BillingTransactionProps[]
    hasMore: boolean
}

export class ListBillingTransactionsUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly repository = new BillingTransactionRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { page = 1, limit = 10 } = params.options ?? {}

        return this.repository.findByProps({}, { page, limit, sortBy: { occurredAt: -1 } }, params.scope ?? Scope.allow(params.actor, Permission.BILLING_READ))
    }
}
