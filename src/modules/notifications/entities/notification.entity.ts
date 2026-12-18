import { BaseEntity, BaseEntityProps } from '@common/base/base.entity'

export interface NotificationProps extends BaseEntityProps {
    type?: string
    title?: string
    body?: string
    url?: string
    data?: Record<string, unknown>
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
        public data?: Record<string, unknown>,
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
            json.data,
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
            data: this.data,
            readAt: this.readAt,
            expiresAt: this.expiresAt,
        }
    }
}
