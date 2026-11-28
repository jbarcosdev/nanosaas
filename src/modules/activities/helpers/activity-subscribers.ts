import { eventBus, EventBus } from '@common/events'
import { logger } from '@common/logger'
import { AuthEventPayload, AuthEventType } from '@modules/authentication/helpers/auth-events'
import { SubscriptionProps, BillingEventType } from '@modules/billing/entities'
import { IntegrationEventPayload, IntegrationEventType } from '@modules/integrations/events/integration.events'
import { OrganizationEventPayload, OrganizationEventType } from '@modules/organizations/entities'
import { Params as TrackParams, TrackActivityUseCase } from '../use-cases/track-activity.use-case'
import { ActivityType } from './activity-catalog'

interface Mapping {
    type: ActivityType
    subject: (payload: any) => { ownerId?: string, organizationId?: string }
    properties?: (payload: any) => Record<string, unknown> | undefined
}

const MAPPINGS: Record<string, Mapping> = {
    [AuthEventType.USER_REGISTERED]: { type: ActivityType.USER_REGISTERED, subject: (payload: AuthEventPayload) => ({ ownerId: payload.userId }) },
    [AuthEventType.LOGIN_SUCCEEDED]: { type: ActivityType.USER_LOGIN, subject: (payload: AuthEventPayload) => ({ ownerId: payload.userId }) },
    [OrganizationEventType.CREATED]: { type: ActivityType.ORGANIZATION_CREATED, subject: (payload: OrganizationEventPayload) => ({ ownerId: payload.userId, organizationId: payload.organizationId }) },
    [OrganizationEventType.MEMBER_ADDED]: { type: ActivityType.ORGANIZATION_MEMBER_ADDED, subject: (payload: OrganizationEventPayload) => ({ ownerId: payload.userId, organizationId: payload.organizationId }) },
    [OrganizationEventType.MEMBER_REMOVED]: { type: ActivityType.ORGANIZATION_MEMBER_REMOVED, subject: (payload: OrganizationEventPayload) => ({ ownerId: payload.userId, organizationId: payload.organizationId }) },
    [IntegrationEventType.CREATED]: { type: ActivityType.INTEGRATION_CONNECTED, subject: (payload: IntegrationEventPayload) => ({ ownerId: payload.ownerId, organizationId: payload.organizationId }), properties: (payload: IntegrationEventPayload) => ({ service: payload.service }) },
    [IntegrationEventType.DELETED]: { type: ActivityType.INTEGRATION_DISCONNECTED, subject: (payload: IntegrationEventPayload) => ({ ownerId: payload.ownerId, organizationId: payload.organizationId }), properties: (payload: IntegrationEventPayload) => ({ service: payload.service }) },
    [BillingEventType.SUBSCRIPTION_CHANGED]: {
        type: ActivityType.SUBSCRIPTION_CHANGED,
        subject: (payload: { subscription?: SubscriptionProps }) => ({ ownerId: payload.subscription?.ownerId ? String(payload.subscription.ownerId) : undefined, organizationId: payload.subscription?.organizationId ? String(payload.subscription.organizationId) : undefined }),
        properties: (payload: { subscription?: SubscriptionProps }) => ({ status: payload.subscription?.status, productId: payload.subscription?.productId }),
    },
}

export const trackActivitySafely = async (params: TrackParams, useCase = new TrackActivityUseCase()): Promise<void> => {
    try {
        await useCase.execute(params)
    } catch (error) {
        logger.warn({ error }, '[Activities] Could not track the activity')
    }
}

export function subscribeActivityTracking (options: { events?: EventBus, types?: string[] } = {}): void {
    const bus = options.events ?? eventBus

    for (const [eventType, mapping] of Object.entries(MAPPINGS)) {
        if (options.types && !options.types.includes(mapping.type)) continue

        bus.subscribe(eventType, async event => {
            const subject = mapping.subject(event.payload)
            if (!subject.ownerId && !subject.organizationId) return

            await trackActivitySafely({ payload: { type: mapping.type, properties: mapping.properties?.(event.payload) }, subject })
        })
    }
}
