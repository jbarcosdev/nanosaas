import { IssueVerificationUseCase, Params as IParams, Output as IOutput } from './use-cases/issue-verification.use-case'
import { ConfirmVerificationUseCase, Params as CParams, Output as COutput } from './use-cases/confirm-verification.use-case'
import { PurgeVerificationsUseCase, Params as PParams, Output as POutput } from './use-cases/purge-verifications.use-case'

export async function issueVerification (props: IParams): Promise<IOutput> {
    const useCase = new IssueVerificationUseCase()
    return useCase.execute(props)
}

export async function confirmVerification (props: CParams): Promise<COutput> {
    const useCase = new ConfirmVerificationUseCase()
    return useCase.execute(props)
}

export async function purgeVerifications (props: PParams): Promise<POutput> {
    const useCase = new PurgeVerificationsUseCase()
    return useCase.execute(props)
}
