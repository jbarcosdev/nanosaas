import { normalizeParams } from '@common/base/params'
import { StartAuthorizationUseCase, Params as SParams, Output as SOutput } from './use-cases/start-authorization.use-case'
import { CompleteAuthorizationUseCase, Params as CParams } from './use-cases/complete-authorization.use-case'

export async function startAuthorization (props: SParams): Promise<SOutput> {
    const startAuthorizationUseCase = new StartAuthorizationUseCase()
    return startAuthorizationUseCase.execute(normalizeParams(props))
}

export async function completeAuthorization (props: CParams): Promise<string> {
    const completeAuthorizationUseCase = new CompleteAuthorizationUseCase()
    return completeAuthorizationUseCase.execute(normalizeParams(props))
}
