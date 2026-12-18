export enum NotificationChannel {
    EMAIL = 'email',
    IN_APP = 'in_app',
    PUSH = 'push',
    SMS = 'sms',
    WHATSAPP = 'whatsapp',
}

export enum NotificationType {
    SYSTEM = 'system',
}

export interface NotificationTypeDefinition {
    type: string
    channels?: NotificationChannel[]
}

export type ResolvedNotificationType = NotificationTypeDefinition & { channels: NotificationChannel[] }

const DEFAULT_CHANNELS = [NotificationChannel.IN_APP]

export class NotificationTypeRegistry {
    private readonly definitions = new Map<string, NotificationTypeDefinition>()

    constructor () {
        for (const type of Object.values(NotificationType)) this.register({ type })
    }

    register (...definitions: NotificationTypeDefinition[]): void {
        for (const definition of definitions) this.definitions.set(definition.type, definition)
    }

    has (type: string): boolean {
        return this.definitions.has(type)
    }

    resolve (type: string): ResolvedNotificationType | undefined {
        const definition = this.definitions.get(type)

        return definition ? { ...definition, channels: definition.channels ?? DEFAULT_CHANNELS } : undefined
    }

    list (): string[] {
        return [...this.definitions.keys()]
    }
}

export const notificationTypes = new NotificationTypeRegistry()

export const notificationConfig = {
    retentionDays: undefined as number | undefined,
}
