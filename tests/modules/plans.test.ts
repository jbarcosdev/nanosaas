import { ResolvePlanUseCase } from '@modules/plans/use-cases/resolve-plan.use-case'
import { CheckLimitUseCase } from '@modules/plans/use-cases/check-limit.use-case'
import { PlanCatalog } from '@modules/plans/helpers/plan-catalog'
import { PlanSource } from '@modules/plans/entities'

const DAY_MS = 24 * 60 * 60 * 1000
const NOW = Date.parse('2026-11-28T00:00:00Z')

const catalog = () => {
    const plans = new PlanCatalog()
    plans.configure({
        plans: [
            { id: 'free', limits: { ledgers: 2, integrations: 1 } },
            { id: 'trial', limits: { ledgers: 10, integrations: 3 } },
            { id: 'pro', productIds: ['pro_month'], limits: { ledgers: null, integrations: 10 } },
        ],
        defaultPlanId: 'free',
        trial: { days: 7, planId: 'trial' },
    })

    return plans
}

const entitlement = (value: any) => ({ execute: async () => value }) as any
const user = (daysOld: number) => ({ userId: 'u1', profile: { createdAt: new Date(NOW - daysOld * DAY_MS) }, isAdmin: () => false }) as any

describe('plans', () => {
    it('resolves the plan of the active subscription before the trial', async () => {
        const result = await new ResolvePlanUseCase(entitlement({ isPremium: true, productId: 'pro_month' }), catalog(), () => NOW).execute({ actor: user(1) })

        expect(result).toMatchObject({ source: PlanSource.SUBSCRIPTION, plan: { id: 'pro' } })
    })

    it('uses the trial plan while the account is young and the default plan afterwards', async () => {
        const resolve = (daysOld: number) => new ResolvePlanUseCase(entitlement({ isPremium: false }), catalog(), () => NOW).execute({ actor: user(daysOld) })

        expect(await resolve(3)).toMatchObject({ source: PlanSource.TRIAL, plan: { id: 'trial' } })
        expect(await resolve(8)).toMatchObject({ source: PlanSource.DEFAULT, plan: { id: 'free' } })
    })

    it('counts the trial from the creation of the organization, not from the user', async () => {
        const organizations = { findById: async () => ({ createdAt: new Date(NOW - 30 * DAY_MS) }) } as any
        const resolve = new ResolvePlanUseCase(entitlement({ isPremium: false }), catalog(), () => NOW, organizations)
        const member = { ...user(1), activeOrganizationId: 'org-1' }

        expect((await resolve.execute({ actor: member })).source).toBe(PlanSource.DEFAULT)
    })

    it('falls back to the default plan when a subscription has a product no plan knows', async () => {
        const result = await new ResolvePlanUseCase(entitlement({ isPremium: true, productId: 'unknown' }), catalog(), () => NOW).execute({ actor: user(30) })

        expect(result.plan.id).toBe('free')
    })

    it('allows what is below the limit, refuses at it and answers 402 when it is enforced', async () => {
        const plans = catalog()
        plans.registerCounter('ledgers', async () => 2)
        const check = new CheckLimitUseCase(new ResolvePlanUseCase(entitlement({ isPremium: false }), plans, () => NOW), plans)

        expect(await check.execute({ actor: user(30), metric: 'ledgers' })).toEqual({ allowed: false, limit: 2, used: 2, planId: 'free' })
        await expect(check.execute({ actor: user(30), metric: 'ledgers', enforce: true })).rejects.toMatchObject({ statusCode: 402 })
    })

    it('treats a null limit as unlimited without counting', async () => {
        const plans = catalog()
        const check = new CheckLimitUseCase(new ResolvePlanUseCase(entitlement({ isPremium: true, productId: 'pro_month' }), plans, () => NOW), plans)

        expect(await check.execute({ actor: user(30), metric: 'ledgers' })).toMatchObject({ allowed: true, limit: null })
    })

    it('fails loudly when a limited resource has no counter and when the plan of the trial does not exist', async () => {
        const plans = catalog()
        const check = new CheckLimitUseCase(new ResolvePlanUseCase(entitlement({ isPremium: false }), plans, () => NOW), plans)

        await expect(check.execute({ actor: user(30), metric: 'integrations' })).rejects.toThrow('No counter')
        expect(() => new PlanCatalog().configure({ plans: [{ id: 'a', limits: {} }], defaultPlanId: 'a', trial: { days: 1, planId: 'zzz' } })).toThrow('zzz')
    })
})
