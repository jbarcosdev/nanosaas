import { IssueApiKeyUseCase, Params as IParams, Output as IOutput } from './use-cases/issue-api-key.use-case'
import { VerifyApiKeyUseCase, Params as VParams, Output as VOutput } from './use-cases/verify-api-key.use-case'
import { ListApiKeysUseCase, Params as LParams, Output as LOutput } from './use-cases/list-api-keys.use-case'
import { RevokeApiKeyUseCase, Params as RParams, Output as ROutput } from './use-cases/revoke-api-key.use-case'
import { RevokeApiKeysUseCase, Params as MParams, Output as MOutput } from './use-cases/revoke-api-keys.use-case'

export async function issueApiKey (props: IParams): Promise<IOutput> {
    const useCase = new IssueApiKeyUseCase()
    return useCase.execute(props)
}

export async function verifyApiKey (props: VParams): Promise<VOutput> {
    const useCase = new VerifyApiKeyUseCase()
    return useCase.execute(props)
}

export async function listApiKeys (props: LParams): Promise<LOutput> {
    const useCase = new ListApiKeysUseCase()
    return useCase.execute(props)
}

export async function revokeApiKey (props: RParams): Promise<ROutput> {
    const useCase = new RevokeApiKeyUseCase()
    return useCase.execute(props)
}

export async function revokeApiKeys (props: MParams): Promise<MOutput> {
    const useCase = new RevokeApiKeysUseCase()
    return useCase.execute(props)
}
