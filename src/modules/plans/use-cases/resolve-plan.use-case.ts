import { profileOf } from '@modules/users/helpers/profile'
import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { GetEntitlementUseCase, Params as EntitlementParams, Output as Entitlement } from '@modules/billing/use-cases/get-entitlement.use-case'
import { OrganizationRepository } from '@modules/organizations/repositories'
import { PlanDefinition, PlanSource } from '../entities'
import { plans, PlanCatalog } from '../helpers/plan-catalog'

const DAY_MS = 24 * 60 * 60 * 1000

export type Params = EntitlementParams

export interface Output {
    plan: PlanDefinition
    source: PlanSource
    entitlement: Entitlement
    trialEndsAt?: Date
}

export class ResolvePlanUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly getEntitlement = new GetEntitlementUseCase(),
        private readonly catalog: PlanCatalog = plans,
        private readonly now = () => Date.now(),
        private readonly organizations = new OrganizationRepository(),
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const entitlement = await this.getEntitlement.execute(params)

        if (entitlement.isPremium) {
            const plan = this.catalog.byProductId(entitlement.productId)
            if (plan) return { plan, source: PlanSource.SUBSCRIPTION, entitlement }
        }

        const { trial } = this.catalog
        const organizationId = params.actor?.activeOrganizationId
        const organization = trial && organizationId ? await this.organizations.findById(organizationId) : null
        const createdAt = organization?.createdAt ?? (trial && params.actor?.userId ? (await profileOf(params.actor)).createdAt : undefined)
        if (trial && createdAt) {
            const trialEndsAt = new Date(new Date(createdAt).getTime() + trial.days * DAY_MS)
            if (trialEndsAt.getTime() > this.now()) return { plan: this.catalog.get(trial.planId)!, source: PlanSource.TRIAL, entitlement, trialEndsAt }
        }

        return { plan: this.catalog.default, source: PlanSource.DEFAULT, entitlement }
    }
}
