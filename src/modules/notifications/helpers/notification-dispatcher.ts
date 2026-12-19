import { ErrorMessage, HttpError, HttpStatus } from '@common/error'
import { eventBus } from '@common/events'
import { logger } from '@common/logger'
import { UserProps } from '@modules/users/entities'
import { Notification } from '../entities'
import { NotificationChannel, ResolvedNotificationType, notificationConfig, notificationTypes } from './notification-catalog'
import { NotificationMessage, NotificationRecipient, notificationChannels } from './notification-channels'
import { NotificationDeliveryResult, NotificationDeliveryStatus, NotificationEventPayload, NotificationEventType } from './notification-events'
import { resolveChannels } from './notification-routing'

const DAY_MS = 24 * 60 * 60 * 1000

export interface NotificationOverride {
    title?: string
    body?: string
    url?: string
    icon?: string
    actionLabel?: string
}

export interface SendNotificationPayload {
    userId: string
    type: string
    title?: string
    body?: string
    url?: string
    icon?: string
    actionLabel?: string
    data?: Record<string, unknown>
    channels?: string[]
    overrides?: Record<string, NotificationOverride>
}

export interface NotificationRoute {
    definition: ResolvedNotificationType
    requested?: string[]
}

const withoutUndefined = (override?: NotificationOverride): NotificationOverride => Object.fromEntries(Object.entries(override ?? {}).filter(([, value]) => value !== undefined))

export class NotificationDispatcher {
    constructor (
        private readonly events = eventBus,
        private readonly now = () => Date.now(),
    ) {}

    route (payload: SendNotificationPayload): NotificationRoute {
        if (!payload?.userId || !payload.type) throw new HttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.MISSING_FIELDS })

        const definition = notificationTypes.resolve(payload.type)
        if (!definition) throw new HttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.INVALID_NOTIFICATION_TYPE, errorDetails: { value: payload.type } })

        const invalid = payload.channels?.find(channel => typeof channel !== 'string' || !notificationChannels.isKnown(channel))
        if (invalid !== undefined) throw new HttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.INVALID_NOTIFICATION_CHANNEL, errorDetails: { value: invalid } })

        return { definition, requested: payload.channels }
    }

    channelsFor ({ definition, requested }: NotificationRoute, user: UserProps): string[] {
        return resolveChannels({ definition, requested, preferences: user.preferences?.notifications, now: this.now() })
    }

    async deliver (payload: SendNotificationPayload, user: UserProps, channels: string[]): Promise<NotificationDeliveryResult[]> {
        const recipient: NotificationRecipient = { userId: payload.userId, email: user.email, language: user.preferences?.language?.isoCode, properties: user.properties }
        const deliveries: NotificationDeliveryResult[] = []

        for (const channel of channels) deliveries.push(channel === NotificationChannel.IN_APP ? { channel, status: NotificationDeliveryStatus.SENT } : await this.deliverTo(channel, recipient, payload))

        return deliveries
    }

    build (payload: SendNotificationPayload, deliveries: NotificationDeliveryResult[]): Notification {
        const message = this.messageFor(NotificationChannel.IN_APP, payload)
        const retention = notificationConfig.retentionDays

        return Notification.fromJSON({
            ownerId: payload.userId,
            ...message,
            deliveries,
            ...(retention ? { expiresAt: new Date(this.now() + retention * DAY_MS) } : {}),
        })
    }

    async created (payload: SendNotificationPayload, notification: Notification): Promise<void> {
        await this.events.publish<NotificationEventPayload>({ type: NotificationEventType.CREATED, payload: { userId: payload.userId, type: payload.type, notificationId: String(notification._id) } })
    }

    private messageFor (channel: string, payload: SendNotificationPayload): NotificationMessage {
        const { type, title, body, url, icon, actionLabel, data } = payload

        return { type, title, body, url, icon, actionLabel, data, ...withoutUndefined(payload.overrides?.[channel]) }
    }

    private async deliverTo (channel: string, recipient: NotificationRecipient, payload: SendNotificationPayload): Promise<NotificationDeliveryResult> {
        const provider = notificationChannels.get(channel)
        if (!provider) return { channel, status: NotificationDeliveryStatus.SKIPPED, reason: 'no_provider' }

        try {
            const outcome = await provider.send({ recipient, message: this.messageFor(channel, payload) })

            return { channel, status: outcome?.status ?? NotificationDeliveryStatus.SENT, ...(outcome?.reason ? { reason: outcome.reason } : {}) }
        } catch (error) {
            const reason = error instanceof Error ? error.message : String(error)
            logger.warn({ error, channel, type: payload.type }, '[Notifications] Delivery failed')
            await this.events.publish<NotificationEventPayload>({ type: NotificationEventType.DELIVERY_FAILED, payload: { userId: payload.userId, type: payload.type, channel, error: reason } })

            return { channel, status: NotificationDeliveryStatus.FAILED, reason }
        }
    }
}
