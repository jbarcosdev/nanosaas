import { BaseEntity, BaseEntityProps } from '@common/base/base.entity'
import { NotificationDeliveryResult } from '../helpers/notification-events'

export interface NotificationProps extends BaseEntityProps {
    type?: string
    title?: string
    body?: string
    url?: string
    icon?: string
    actionLabel?: string
    data?: Record<string, unknown>
    deliveries?: NotificationDeliveryResult[]
    seenAt?: string | Date | null
    readAt?: string | Date | null
    expiresAt?: string | Date
}

export class Notification extends BaseEntity {
    constructor (
        props: NotificationProps,
        public type?: string,
        public title?: string,
        public body?: string,
        public url?: string,
        public icon?: string,
        public actionLabel?: string,
        public data?: Record<string, unknown>,
        public deliveries?: NotificationDeliveryResult[],
        public seenAt?: Date,
        public readAt?: Date,
        public expiresAt?: Date,
    ) {
        super(props)
    }

    static fromJSON (json: NotificationProps): Notification {
        return new Notification(
            json,
            BaseEntity.toText(json.type),
            BaseEntity.toText(json.title),
            BaseEntity.toText(json.body),
            BaseEntity.toText(json.url),
            BaseEntity.toText(json.icon),
            BaseEntity.toText(json.actionLabel),
            json.data,
            json.deliveries?.map(delivery => ({ ...delivery })),
            BaseEntity.toDate(json.seenAt ?? undefined),
            BaseEntity.toDate(json.readAt ?? undefined),
            BaseEntity.toDate(json.expiresAt),
        )
    }

    toJSON (): NotificationProps {
        return {
            ...super.toJSON(),
            type: this.type,
            title: this.title,
            body: this.body,
            url: this.url,
            icon: this.icon,
            actionLabel: this.actionLabel,
            data: this.data,
            deliveries: this.deliveries,
            seenAt: this.seenAt,
            readAt: this.readAt,
            expiresAt: this.expiresAt,
        }
    }
}
