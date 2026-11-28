import { normalizeParams } from '@common/base/params'
import { GetBillingAccountUseCase, Params as AParams, Output as AOutput } from './use-cases/get-billing-account.use-case'
import { RecordBillingTransactionUseCase, Params as RParams, Output as ROutput } from './use-cases/record-billing-transaction.use-case'
import { ListBillingTransactionsUseCase, Params as LParams, Output as LOutput } from './use-cases/list-billing-transactions.use-case'
import { SaveSubscriptionUseCase, Params as SParams, Output as SOutput } from './use-cases/save-subscription.use-case'
import { GetEntitlementUseCase, Params as EParams, Output as EOutput } from './use-cases/get-entitlement.use-case'
import { StartCheckoutUseCase, Params as CParams, Output as COutput } from './use-cases/start-checkout.use-case'
import { CreateBillingPortalUseCase, Params as PParams, Output as POutput } from './use-cases/create-billing-portal.use-case'
import { ListBillingAccountsUseCase, Params as XParams, Output as XOutput } from './use-cases/list-billing-accounts.use-case'
import { HandleBillingWebhookUseCase, Params as WParams, Output as WOutput } from './use-cases/handle-billing-webhook.use-case'

export async function getBillingAccount (props: AParams): Promise<AOutput> {
    const useCase = new GetBillingAccountUseCase()
    return useCase.execute(normalizeParams(props))
}

export async function recordBillingTransaction (props: RParams): Promise<ROutput> {
    const useCase = new RecordBillingTransactionUseCase()
    return useCase.execute(normalizeParams(props))
}

export async function listBillingTransactions (props: LParams): Promise<LOutput> {
    const useCase = new ListBillingTransactionsUseCase()
    return useCase.execute(normalizeParams(props))
}

export async function saveSubscription (props: SParams): Promise<SOutput> {
    const useCase = new SaveSubscriptionUseCase()
    return useCase.execute(normalizeParams(props))
}

export async function getEntitlement (props: EParams): Promise<EOutput> {
    const useCase = new GetEntitlementUseCase()
    return useCase.execute(normalizeParams(props))
}

export async function startCheckout (props: CParams): Promise<COutput> {
    const useCase = new StartCheckoutUseCase()
    return useCase.execute(normalizeParams(props))
}

export async function createBillingPortal (props: PParams): Promise<POutput> {
    const useCase = new CreateBillingPortalUseCase()
    return useCase.execute(normalizeParams(props))
}

export async function handleBillingWebhook (props: WParams): Promise<WOutput> {
    const useCase = new HandleBillingWebhookUseCase()
    return useCase.execute(normalizeParams(props))
}

export async function listBillingAccounts (props: XParams): Promise<XOutput> {
    const useCase = new ListBillingAccountsUseCase()
    return useCase.execute(normalizeParams(props))
}
