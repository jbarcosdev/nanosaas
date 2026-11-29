import { ActorLike } from './actor'
import { RequestContext } from './request-context'
import { Scope } from '@common/db'
import { BaseApp } from './base.app'

export interface BaseUseCaseParams {
    actor?: ActorLike
    requestContext?: RequestContext
    scope?: Scope
}

export abstract class BaseUseCase<TReq, TRes> extends BaseApp {
    abstract execute (params?: TReq): Promise<TRes>
}
