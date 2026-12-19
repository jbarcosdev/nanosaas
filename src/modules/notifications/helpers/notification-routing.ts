import { NotificationPreferencesProps } from '@modules/users/entities'
import { NotificationChannel, ResolvedNotificationType } from './notification-catalog'
import { notificationChannels } from './notification-channels'

export interface ChannelRoutingParams {
    definition: ResolvedNotificationType
    requested?: string[]
    preferences?: NotificationPreferencesProps
    now: number
}

const isMuted = (until: string | Date | undefined, now: number): boolean => Boolean(until) && new Date(until as string | Date).getTime() > now

const unique = (items: string[]): string[] => [...new Set(items)]

export const resolveChannels = ({ definition, requested, preferences, now }: ChannelRoutingParams): string[] => {
    const declared = requested ?? definition.channels
    if (definition.mandatory) return unique(declared)

    const typePreferences = preferences?.types?.[definition.type] ?? {}
    const optedIn = requested ? [] : Object.entries(typePreferences).filter(([channel, enabled]) => enabled === true && notificationChannels.isKnown(channel)).map(([channel]) => channel)
    const globallyMuted = isMuted(preferences?.mutedUntil, now)

    return unique([...declared, ...optedIn]).filter(channel => {
        if (channel === NotificationChannel.IN_APP) return true
        if (globallyMuted) return false

        const preference = preferences?.channels?.[channel]
        if (preference?.enabled === false || isMuted(preference?.mutedUntil, now)) return false

        return typePreferences[channel] !== false
    })
}
