import { BaseEntity } from '@common/base/base.entity'

export interface NotificationChannelPreferenceProps {
    enabled?: boolean
    mutedUntil?: string | Date
}

export interface NotificationPreferencesProps {
    mutedUntil?: string | Date
    channels?: Record<string, NotificationChannelPreferenceProps>
    types?: Record<string, Record<string, boolean>>
}

const entriesOf = (value: unknown): [string, unknown][] => value && typeof value === 'object' ? Object.entries(value) : []

export class NotificationChannelPreference {
    constructor (
        public enabled?: boolean,
        public mutedUntil?: Date,
    ) {}

    static fromJSON (props: NotificationChannelPreferenceProps): NotificationChannelPreference {
        return new NotificationChannelPreference(
            typeof props?.enabled === 'boolean' ? props.enabled : undefined,
            BaseEntity.toDate(props?.mutedUntil),
        )
    }

    toJSON (): NotificationChannelPreferenceProps {
        return {
            enabled: this.enabled,
            mutedUntil: this.mutedUntil,
        }
    }
}

export class NotificationPreferences {
    constructor (
        public mutedUntil?: Date,
        public channels?: Record<string, NotificationChannelPreference>,
        public types?: Record<string, Record<string, boolean>>,
    ) {}

    static fromJSON (props: NotificationPreferencesProps): NotificationPreferences {
        const channels = entriesOf(props.channels).map(([channel, value]) => [channel, NotificationChannelPreference.fromJSON(value as NotificationChannelPreferenceProps)] as const)
        const types = entriesOf(props.types).map(([type, value]) => [type, Object.fromEntries(entriesOf(value).filter(([, enabled]) => typeof enabled === 'boolean')) as Record<string, boolean>] as const)

        return new NotificationPreferences(
            BaseEntity.toDate(props.mutedUntil),
            channels.length ? Object.fromEntries(channels) : undefined,
            types.length ? Object.fromEntries(types) : undefined,
        )
    }

    toJSON (): NotificationPreferencesProps {
        return {
            mutedUntil: this.mutedUntil,
            channels: this.channels && Object.fromEntries(Object.entries(this.channels).map(([channel, value]) => [channel, value.toJSON()])),
            types: this.types,
        }
    }
}
