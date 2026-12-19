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
    channels?: string[]
    mandatory?: boolean
}

export type ResolvedNotificationType = NotificationTypeDefinition & { channels: string[], mandatory: boolean }

const DEFAULT_CHANNELS: string[] = [NotificationChannel.IN_APP]

export class NotificationTypeRegistry {
    private readonly definitions = new Map<string, NotificationTypeDefinition>()

    constructor () {
        this.register({ type: NotificationType.SYSTEM, mandatory: true })
    }

    register (...definitions: NotificationTypeDefinition[]): void {
        for (const definition of definitions) this.definitions.set(definition.type, definition)
    }

    has (type: string): boolean {
        return this.definitions.has(type)
    }

    resolve (type: string): ResolvedNotificationType | undefined {
        const definition = this.definitions.get(type)

        return definition ? { ...definition, channels: definition.channels ?? DEFAULT_CHANNELS, mandatory: definition.mandatory ?? false } : undefined
    }

    list (): string[] {
        return [...this.definitions.keys()]
    }
}

export const notificationTypes = new NotificationTypeRegistry()

export const notificationConfig = {
    retentionDays: undefined as number | undefined,
}
