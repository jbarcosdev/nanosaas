import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { plans, PlanCatalog } from '../helpers/plan-catalog'
import { Params as PlanParams, ResolvePlanUseCase } from './resolve-plan.use-case'
import { ErrorMessage, HttpStatus } from '@common/error'

export interface Params extends PlanParams {
    metric?: string
    increment?: number
    enforce?: boolean
}

export interface Output {
    allowed: boolean
    limit: number | null
    used: number
    planId: string
}

export class CheckLimitUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly resolvePlan = new ResolvePlanUseCase(),
        private readonly catalog: PlanCatalog = plans,
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { metric, increment = 1, enforce = false } = params
        if (!metric) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.MISSING_FIELDS })

        const { plan } = await this.resolvePlan.execute(params)
        const limit = plan.limits[metric] ?? null

        if (limit === null) return { allowed: true, limit, used: 0, planId: plan.id }

        const counter = this.catalog.counterOf(metric)
        if (!counter) throw new Error(`[Plans] No counter registered for ${metric}`)

        const used = await counter(params.scope ?? Scope.canView(params.actor))
        const allowed = used + increment <= limit

        if (!allowed && enforce) this.throwHttpError({ statusCode: HttpStatus.PAYMENT_REQUIRED, errorMessage: ErrorMessage.NEED_TO_UPGRADE_SUBSCRIPTION, errorDetails: { metric, limit, planId: plan.id } })

        return { allowed, limit, used, planId: plan.id }
    }
}
