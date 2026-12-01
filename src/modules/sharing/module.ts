import { ActorLike } from '@common/base/actor'
import { Scope } from '@common/db'
import { ViewerResolver } from './helpers/viewer'
import { ListSharesUseCase, Params as LParams, Output as LOutput } from './use-cases/list-shares.use-case'
import { ShareRecordUseCase, Params as SParams, Output as SOutput } from './use-cases/share-record.use-case'
import { UnshareRecordUseCase, Params as UParams, Output as UOutput } from './use-cases/unshare-record.use-case'

export async function withViewer (scope: Scope, actor: Pick<ActorLike, 'userId'>): Promise<Scope> {
    return scope.withViewer(await new ViewerResolver().resolve(actor.userId!))
}

export async function shareRecord (props: SParams): Promise<SOutput> {
    return new ShareRecordUseCase().execute(props)
}

export async function unshareRecord (props: UParams): Promise<UOutput> {
    return new UnshareRecordUseCase().execute(props)
}

export async function listShares (props: LParams): Promise<LOutput> {
    return new ListSharesUseCase().execute(props)
}
