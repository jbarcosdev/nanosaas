import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { BillingTransaction, BillingTransactionProps, BillingTransactionType } from '../entities'
import { BillingAccountRepository, BillingTransactionRepository } from '../repositories'
import { ErrorMessage, HttpStatus } from '@common/error'

const recordScope = Scope.system('billing: the movements of the providers are recorded from webhooks, verifications and backfills, without a user')

const NEGATIVE_TYPES: string[] = [BillingTransactionType.REFUND, BillingTransactionType.REVOCATION]

export interface Params extends BaseUseCaseParams {
    payload?: BillingTransactionProps
    toUsd?: (amount: number, currency?: string) => Promise<number | undefined>
}

export type Output = BillingTransactionProps

export class RecordBillingTransactionUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly repository = new BillingTransactionRepository(),
        private readonly accounts = new BillingAccountRepository(),
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { payload: transaction, toUsd } = params
        if (!transaction) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.MISSING_FIELDS })
        const { platform, type, externalId, billingId, occurredAt } = transaction

        if (!platform || !type || !externalId || !billingId || !occurredAt) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.MISSING_FIELDS })

        const account = await this.accounts.findByBillingId(billingId, recordScope)
        if (!account) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.BILLING_ACCOUNT_NOT_FOUND })

        const existing = await this.repository.findByKey(platform, externalId, type, recordScope)
        if (existing) return existing

        const sign = NEGATIVE_TYPES.includes(type) ? -1 : 1
        const amount = transaction.amount === undefined ? undefined : sign * Math.abs(transaction.amount)
        let amountUsd = transaction.amountUsd !== undefined ? sign * Math.abs(transaction.amountUsd) : undefined
        if (amountUsd === undefined && amount !== undefined && toUsd) {
            const usd = await toUsd(Math.abs(amount), transaction.currency)
            amountUsd = usd === undefined ? undefined : Math.sign(amount) * usd
        }

        try {
            const created = await this.repository.create(BillingTransaction.fromJSON({ ...transaction, amount, amountUsd, ownerId: account.ownerId, organizationId: account.organizationId }), recordScope)

            return created.toJSON()
        } catch (error: any) {
            if (error?.code !== 11000) throw error

            return (await this.repository.findByKey(platform, externalId, type, recordScope))!
        }
    }
}
