import { normalizeParams } from '@common/base/params'
import { CreateIntegrationUseCase, Params as CParams, Output as COutput } from './use-cases/create-integration.use-case'
import { UpdateIntegrationUseCase, Params as UParams, Output as UOutput } from './use-cases/update-integration.use-case'
import { GetIntegrationUseCase, Params as GParams, Output as GOutput } from './use-cases/get-integration.use-case'
import { ListIntegrationsUseCase, Params as LParams, Output as LOutput } from './use-cases/list-integrations.use-case'
import { DeleteIntegrationUseCase, Params as DParams, Output as DOutput } from './use-cases/delete-integration.use-case'
import { GetAccessTokenUseCase, Params as AParams, Output as AOutput } from './use-cases/get-access-token.use-case'
import { CheckIntegrationCredentialsUseCase, Params as KParams, Output as KOutput } from './use-cases/check-integration-credentials.use-case'

export async function createIntegration (props: CParams): Promise<COutput> {
    const useCase = new CreateIntegrationUseCase()
    return useCase.execute(normalizeParams(props))
}

export async function updateIntegration (props: UParams): Promise<UOutput> {
    const useCase = new UpdateIntegrationUseCase()
    return useCase.execute(normalizeParams(props))
}

export async function getIntegration (props: GParams): Promise<GOutput> {
    const useCase = new GetIntegrationUseCase()
    return useCase.execute(normalizeParams(props))
}

export async function listIntegrations (props: LParams): Promise<LOutput> {
    const useCase = new ListIntegrationsUseCase()
    return useCase.execute(normalizeParams(props))
}

export async function deleteIntegration (props: DParams): Promise<DOutput> {
    const useCase = new DeleteIntegrationUseCase()
    return useCase.execute(normalizeParams(props))
}

export async function getIntegrationAccessToken (props: AParams): Promise<AOutput> {
    const useCase = new GetAccessTokenUseCase()
    return useCase.execute(normalizeParams(props))
}

export async function checkIntegrationCredentials (props: KParams): Promise<KOutput> {
    const useCase = new CheckIntegrationCredentialsUseCase()
    return useCase.execute(normalizeParams(props))
}
