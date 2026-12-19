import { NotificationChannel } from './notification-catalog'
import { NotificationDeliveryStatus } from './notification-events'

export interface NotificationRecipient {
    userId: string
    email?: string
    language?: string
    properties?: Record<string, unknown>
}

export interface NotificationMessage {
    type: string
    title?: string
    body?: string
    url?: string
    icon?: string
    actionLabel?: string
    data?: Record<string, unknown>
}

export interface NotificationDeliveryOutcome {
    status?: NotificationDeliveryStatus.SENT | NotificationDeliveryStatus.SKIPPED
    reason?: string
}

export interface NotificationChannelProvider {
    send (delivery: { recipient: NotificationRecipient, message: NotificationMessage }): Promise<void | NotificationDeliveryOutcome>
}

export class NotificationChannelRegistry {
    private readonly providers = new Map<string, NotificationChannelProvider>()

    register (channel: string, provider: NotificationChannelProvider): void {
        this.providers.set(channel, provider)
    }

    get (channel: string): NotificationChannelProvider | undefined {
        return this.providers.get(channel)
    }

    has (channel: string): boolean {
        return this.providers.has(channel)
    }

    isKnown (channel: string): boolean {
        return this.providers.has(channel) || Object.values<string>(NotificationChannel).includes(channel)
    }

    clear (): void {
        this.providers.clear()
    }
}

export const notificationChannels = new NotificationChannelRegistry()
