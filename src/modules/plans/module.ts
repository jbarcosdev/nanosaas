import { normalizeParams } from '@common/base/params'
import { ResolvePlanUseCase, Params as RParams, Output as ROutput } from './use-cases/resolve-plan.use-case'
import { CheckLimitUseCase, Params as CParams, Output as COutput } from './use-cases/check-limit.use-case'

export async function resolvePlan (props: RParams): Promise<ROutput> {
    const useCase = new ResolvePlanUseCase()
    return useCase.execute(normalizeParams(props))
}

export async function checkLimit (props: CParams): Promise<COutput> {
    const useCase = new CheckLimitUseCase()
    return useCase.execute(normalizeParams(props))
}

export async function assertLimit (props: CParams): Promise<COutput> {
    const useCase = new CheckLimitUseCase()
    return useCase.execute({ ...normalizeParams(props), enforce: true })
}
