# Billing and plans

Billing needs permissions, not a base role: `billing.read` to look at accounts, movements and subscriptions, `billing.manage` to create accounts, subscribe, pay and open the portal. An accountant is a member with a role that has those two. `getEntitlement` and `resolvePlan` only need to be a member, so every member knows what the organization can use.

`nanosaas/billing` is provider neutral. Everything hangs from a **billing account**, and an account belongs to an organization and, optionally, to one resource of it. That is what makes it flexible:

- A product that bills the organization (an app where each customer is one organization) uses the organization account: no `resource`.
- A product that bills each resource apart (a PaaS where every agent, project or domain has its own subscription, as Cloudflare, MongoDB Atlas or Vercel do) passes `resource: { type: 'agent', id }` and gets one account per resource.
- Both can coexist in the same product. `listBillingAccounts` lists the accounts of the organization.

- `getBillingAccount({ resource?, create? })`: gets or creates the account (`billingId` is a permanent uuid for the stores). Owner or admin. One active account per organization and resource.
- `recordBillingTransaction`: append only ledger, idempotent by `platform`, `externalId` and `type`, refunds and revocations are negative, `billingId` must exist and the movement takes the organization of the account. Pass `toUsd` to convert.
- `saveSubscription({ payload, resource? })`: creates or updates by `externalId` on the account (`payload.billingId`, or the account of the resource, or the organization one) and publishes `BillingEventType.SUBSCRIPTION_CHANGED`. The subscription takes the organization of the account, so a trusted flow only needs the `billingId`.
- `getEntitlement({ resource? | billingId? })`: `{ isPremium, billingId, source, productId, expiresAt, autoRenew }` for that account; entitled statuses are `active`, `trialing` and `past_due` and the period must not be over. It never creates an account.
- `startCheckout({ payload: { productKey, successUrl, returnUrl, metadata, resource? } })` creates or reuses the account and sends its `billingId` in the metadata of the checkout. `createBillingPortal` and `handleBillingWebhook` go through a `BillingProvider` (`setBillingProvider`); the customer of the provider is the organization. `PolarBillingProvider` is included; Apple and Google verification stay in your app and call `recordBillingTransaction` and `saveSubscription`.
- `billingPlatforms.register('stripe')` to add a platform.

`handleBillingWebhook` drops out of order notifications (`lastNotificationAt`), updates a known subscription, **creates** the subscription of the account named in `metadata.billingId` when it is new, and publishes the event so the app can derive its own state (an agent suspended, a feature turned on).

## Plans

```ts
import { plans } from 'nanosaas/plans'

plans.configure({
    plans: [
        { id: 'free', limits: { ledgers: 2, integrations: 1 } },
        { id: 'trial', limits: { ledgers: 10, integrations: 3 } },
        { id: 'pro', productIds: ['pro_month'], limits: { ledgers: null, integrations: 10 } },
    ],
    defaultPlanId: 'free',
    trial: { days: 7, planId: 'trial' },
})
plans.registerCounter('ledgers', scope => ledgerRepository.count({ scope }))   // a metric
```

`resolvePlan({ resource? })` returns the plan of the active subscription of that account, else the trial (counted from the creation of the organization), else the default, so each resource can have its own plan. `checkLimit({ metric })` answers `{ allowed, limit, used, planId }` and `assertLimit` answers 402 `NEED_TO_UPGRADE_SUBSCRIPTION`. A `null` limit is unlimited.
