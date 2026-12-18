import { NotificationChannel } from './notification-catalog'

export interface NotificationRecipient {
    userId: string
    email?: string
    language?: string
}

export interface NotificationMessage {
    type: string
    title?: string
    body?: string
    url?: string
    data?: Record<string, unknown>
}

export interface NotificationChannelProvider {
    send (delivery: { recipient: NotificationRecipient, message: NotificationMessage }): Promise<void>
}

export class NotificationChannelRegistry {
    private readonly providers = new Map<string, NotificationChannelProvider>()

    register (channel: NotificationChannel, provider: NotificationChannelProvider): void {
        this.providers.set(channel, provider)
    }

    get (channel: NotificationChannel): NotificationChannelProvider | undefined {
        return this.providers.get(channel)
    }

    has (channel: NotificationChannel): boolean {
        return this.providers.has(channel)
    }

    clear (): void {
        this.providers.clear()
    }
}

export const notificationChannels = new NotificationChannelRegistry()
