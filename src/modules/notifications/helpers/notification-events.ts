import { NotificationChannel } from './notification-catalog'

export enum NotificationEventType {
    CREATED = 'notification.created',
    DELIVERY_FAILED = 'notification.delivery_failed',
}

export interface NotificationEventPayload {
    userId: string
    type: string
    notificationId?: string
    channel?: NotificationChannel
    error?: string
}

export enum NotificationDeliveryStatus {
    FAILED = 'failed',
    SENT = 'sent',
    SKIPPED = 'skipped',
}

export interface NotificationDeliveryResult {
    channel: NotificationChannel
    status: NotificationDeliveryStatus
    error?: string
}
