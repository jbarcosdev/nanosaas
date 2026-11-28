import type { BaseUseCaseParams } from './base.use-case'
import { RequestContext } from './request-context'

export function normalizeParams<T extends BaseUseCaseParams> (props: T): T {
    const actor = props.actor ?? props.currentUser
    const requestContext = props.requestContext ?? (props.currentSession ? RequestContext.fromLegacy(props.currentSession.toJson()) : undefined)

    return { ...props, actor, requestContext }
}
