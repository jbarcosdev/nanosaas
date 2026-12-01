import { ActorLike } from '@common/base/actor'
import { Scope } from '@common/db'

export interface AccessParams {
    actor?: ActorLike
    scope?: Scope
}

export const scopeOfPerson = (params: AccessParams): Scope => params.scope ?? Scope.canEdit(params.actor)
