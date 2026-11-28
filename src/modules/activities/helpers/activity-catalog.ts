export enum ActivityType {
    USER_REGISTERED = 'user_registered',
    USER_LOGIN = 'user_login',
    USER_LOGOUT = 'user_logout',
    USER_ONLINE = 'user_online',
    USER_OFFLINE = 'user_offline',
    PAGE_VIEW = 'page_view',
    PAYMENT_STARTED = 'payment_started',
    PAYMENT_COMPLETED = 'payment_completed',
    SUBSCRIPTION_CHANGED = 'subscription_changed',
    ORGANIZATION_CREATED = 'organization_created',
    ORGANIZATION_MEMBER_ADDED = 'organization_member_added',
    ORGANIZATION_MEMBER_REMOVED = 'organization_member_removed',
    INTEGRATION_CONNECTED = 'integration_connected',
    INTEGRATION_DISCONNECTED = 'integration_disconnected',
}

export class ActivityCatalog {
    private readonly types = new Set<string>(Object.values(ActivityType))

    register (...types: string[]): void {
        for (const type of types) this.types.add(type)
    }

    has (type: string): boolean {
        return this.types.has(type)
    }

    list (): string[] {
        return [...this.types]
    }
}

export const activityTypes = new ActivityCatalog()

export const activityConfig = {
    retentionDays: undefined as number | undefined,
}
