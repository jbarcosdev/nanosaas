import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { eventBus } from '@common/events'
import { Activity, ActivityProps } from '../entities'
import { activityConfig } from '../helpers/activity-catalog'
import { ActivityRepository } from '../repositories'
import { ErrorMessage, HttpStatus } from '@common/error'

const DAY_MS = 24 * 60 * 60 * 1000

export interface Params extends BaseUseCaseParams {
    payload?: Pick<ActivityProps, 'type' | 'pageUrl' | 'properties'>
    subject?: { ownerId?: string, organizationId?: string }
}

export type Output = ActivityProps

export enum ActivityEventType {
    TRACKED = 'activity.tracked',
}

export class TrackActivityUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly repository = new ActivityRepository(),
        private readonly events = eventBus,
        private readonly now = () => Date.now(),
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { payload, actor, requestContext, subject } = params
        if (!payload?.type) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.MISSING_FIELDS })

        const owner = subject ?? (actor && !actor.activeOrganizationId ? { ownerId: actor.userId } : undefined)
        const anonymous = !actor && !owner?.ownerId
        const retention = activityConfig.retentionDays

        const activity = Activity.fromJSON({
            type: payload.type,
            pageUrl: payload.pageUrl,
            properties: payload.properties,
            isAnonymous: anonymous ? true : undefined,
            context: requestContext?.toJSON(),
            ...(owner?.ownerId ? { ownerId: owner.ownerId } : {}),
            ...(owner?.organizationId ? { organizationId: owner.organizationId } : {}),
            ...(retention ? { expiresAt: new Date(this.now() + retention * DAY_MS) } : {}),
        })

        const scope = params.scope ?? (actor && !owner ? Scope.canEdit(actor) : Scope.system('activity: tracked for an anonymous visitor or on behalf of an event'))
        await this.repository.create(activity, scope)

        await this.events.publish({ type: ActivityEventType.TRACKED, payload: { activity: activity.toJSON() } })

        return activity.toJSON()
    }
}
