import { ActorLike } from './actor'
import { CurrentSession } from './current-session'
import { RequestContext } from './request-context'
import { Scope } from '@common/db'
import { BaseApp } from './base.app'

export interface BaseUseCaseParams {
    actor?: ActorLike
    requestContext?: RequestContext
    scope?: Scope
    /** @deprecated Use actor. Accepted until 0.3.0 by the functions of the modules and by the routes. */
    currentUser?: ActorLike
    /** @deprecated Use requestContext. Accepted until 0.3.0 by the functions of the modules and by the routes. */
    currentSession?: CurrentSession
}

export abstract class BaseUseCase<TReq, TRes> extends BaseApp {
    abstract execute (params?: TReq): Promise<TRes>
}
