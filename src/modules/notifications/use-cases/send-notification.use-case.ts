import { BaseEntity } from '@common/base/base.entity'
import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { ErrorMessage, HttpStatus } from '@common/error'
import { eventBus } from '@common/events'
import { NotificationPreferencesProps, UserProps } from '@modules/users/entities'
import { UserRepository } from '@modules/users/repositories'
import { Notification, NotificationPreferenceProps, NotificationProps } from '../entities'
import { NotificationChannel, notificationConfig, notificationTypes } from '../helpers/notification-catalog'
import { NotificationRecipient, notificationChannels } from '../helpers/notification-channels'
import { NotificationDeliveryResult, NotificationDeliveryStatus, NotificationEventPayload, NotificationEventType } from '../helpers/notification-events'
import { NotificationPreferenceRepository, NotificationRepository } from '../repositories'

const DAY_MS = 24 * 60 * 60 * 1000

const CHANNEL_SWITCH: Record<NotificationChannel, keyof NotificationPreferencesProps> = {
    [NotificationChannel.EMAIL]: 'emailEnabled',
    [NotificationChannel.IN_APP]: 'inAppEnabled',
    [NotificationChannel.PUSH]: 'pushEnabled',
    [NotificationChannel.SMS]: 'smsEnabled',
    [NotificationChannel.WHATSAPP]: 'whatsappEnabled',
}

export interface SendNotificationPayload {
    userId: string
    type: string
    title?: string
    body?: string
    url?: string
    data?: Record<string, unknown>
    channels?: NotificationChannel[]
}

export interface Params extends BaseUseCaseParams {
    payload?: SendNotificationPayload
}

export interface Output {
    notification?: NotificationProps
    deliveries: NotificationDeliveryResult[]
}

export class SendNotificationUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly repository = new NotificationRepository(),
        private readonly preferences = new NotificationPreferenceRepository(),
        private readonly users = new UserRepository(),
        private readonly events = eventBus,
        private readonly now = () => Date.now(),
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { payload, scope } = params
        if (!scope?.trusted) this.throwError403()
        if (!payload?.userId || !payload.type) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.MISSING_FIELDS })

        const definition = notificationTypes.resolve(payload.type)
        if (!definition) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.INVALID_NOTIFICATION_TYPE, errorDetails: { value: payload.type } })

        const requested = payload.channels?.map(channel => BaseEntity.toEnum(NotificationChannel, channel, ErrorMessage.INVALID_NOTIFICATION_CHANNEL)!) ?? definition.channels
        const user = await this.users.findById(payload.userId, scope)
        if (!user || user.disabledAt) return { deliveries: [] }

        const disabled = await this.preferences.findDisabled(payload.userId, scope)
        const channels = requested.filter(channel => this.isEnabled(channel, payload.type, user, disabled))
        const result: Output = { deliveries: [] }

        if (channels.includes(NotificationChannel.IN_APP)) {
            result.notification = await this.store(payload, scope)
            result.deliveries.push({ channel: NotificationChannel.IN_APP, status: NotificationDeliveryStatus.SENT })
        }

        const recipient: NotificationRecipient = { userId: payload.userId, email: user.email, language: user.preferences?.language?.isoCode }

        for (const channel of channels.filter(item => item !== NotificationChannel.IN_APP)) result.deliveries.push(await this.deliver(channel, recipient, payload))

        return result
    }

    private isEnabled (channel: NotificationChannel, type: string, user: UserProps, disabled: NotificationPreferenceProps[]): boolean {
        if (user.preferences?.notifications?.[CHANNEL_SWITCH[channel]] === false) return false

        return !disabled.some(item => item.type === type && item.channel === channel)
    }

    private async store (payload: SendNotificationPayload, scope: NonNullable<Params['scope']>): Promise<NotificationProps> {
        const retention = notificationConfig.retentionDays
        const notification = Notification.fromJSON({
            ownerId: payload.userId,
            type: payload.type,
            title: payload.title,
            body: payload.body,
            url: payload.url,
            data: payload.data,
            ...(retention ? { expiresAt: new Date(this.now() + retention * DAY_MS) } : {}),
        })

        await this.repository.create(notification, scope)
        await this.events.publish<NotificationEventPayload>({ type: NotificationEventType.CREATED, payload: { userId: payload.userId, type: payload.type, notificationId: String(notification._id) } })

        return notification.toJSON()
    }

    private async deliver (channel: NotificationChannel, recipient: NotificationRecipient, payload: SendNotificationPayload): Promise<NotificationDeliveryResult> {
        const provider = notificationChannels.get(channel)
        if (!provider) return { channel, status: NotificationDeliveryStatus.SKIPPED }

        try {
            await provider.send({ recipient, message: { type: payload.type, title: payload.title, body: payload.body, url: payload.url, data: payload.data } })

            return { channel, status: NotificationDeliveryStatus.SENT }
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error)
            this.logger.warn({ error, channel, type: payload.type }, '[Notifications] Delivery failed')
            await this.events.publish<NotificationEventPayload>({ type: NotificationEventType.DELIVERY_FAILED, payload: { userId: payload.userId, type: payload.type, channel, error: message } })

            return { channel, status: NotificationDeliveryStatus.FAILED, error: message }
        }
    }
}
