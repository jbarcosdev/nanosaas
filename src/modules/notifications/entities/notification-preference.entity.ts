import { BaseEntity, BaseEntityProps } from '@common/base/base.entity'
import { NotificationChannel } from '../helpers/notification-catalog'
import { ErrorMessage } from '@common/error'

export interface NotificationPreferenceProps extends BaseEntityProps {
    type?: string
    channel?: string
    enabled?: boolean
}

export interface NotificationPreferenceView {
    type: string
    channel: NotificationChannel
    enabled: boolean
}

export class NotificationPreference extends BaseEntity {
    constructor (
        props: NotificationPreferenceProps,
        public type?: string,
        public channel?: NotificationChannel,
        public enabled?: boolean,
    ) {
        super(props)
    }

    static fromJSON (json: NotificationPreferenceProps): NotificationPreference {
        return new NotificationPreference(
            json,
            BaseEntity.toText(json.type),
            BaseEntity.toEnum(NotificationChannel, json.channel, ErrorMessage.INVALID_NOTIFICATION_CHANNEL),
            json.enabled,
        )
    }

    toJSON (): NotificationPreferenceProps {
        return {
            ...super.toJSON(),
            type: this.type,
            channel: this.channel,
            enabled: this.enabled,
        }
    }
}
