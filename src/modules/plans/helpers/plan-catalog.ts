import { PlanDefinition, ResourceCounter, TrialConfig } from '../entities'

export interface PlanCatalogConfig {
    plans: PlanDefinition[]
    defaultPlanId: string
    trial?: TrialConfig
}

export class PlanCatalog {
    private plans = new Map<string, PlanDefinition>()
    private defaultPlanId?: string
    private trialConfig?: TrialConfig
    private counters = new Map<string, ResourceCounter>()

    configure (config: PlanCatalogConfig): void {
        this.plans = new Map(config.plans.map(plan => [plan.id, plan]))
        this.defaultPlanId = config.defaultPlanId
        this.trialConfig = config.trial

        for (const id of [config.defaultPlanId, config.trial?.planId]) {
            if (id && !this.plans.has(id)) throw new Error(`[Plans] The plan ${id} is not defined`)
        }
    }

    get (id: string): PlanDefinition | undefined {
        return this.plans.get(id)
    }

    byProductId (productId?: string): PlanDefinition | undefined {
        return productId ? [...this.plans.values()].find(plan => plan.productIds?.includes(productId)) : undefined
    }

    get default (): PlanDefinition {
        const plan = this.defaultPlanId ? this.plans.get(this.defaultPlanId) : undefined
        if (!plan) throw new Error('[Plans] No plans configured, call plans.configure first')

        return plan
    }

    get trial (): TrialConfig | undefined {
        return this.trialConfig
    }

    registerCounter (metric: string, counter: ResourceCounter): void {
        this.counters.set(metric, counter)
    }

    counterOf (metric: string): ResourceCounter | undefined {
        return this.counters.get(metric)
    }

    clear (): void {
        this.plans.clear()
        this.counters.clear()
        this.defaultPlanId = undefined
        this.trialConfig = undefined
    }
}

export const plans = new PlanCatalog()
