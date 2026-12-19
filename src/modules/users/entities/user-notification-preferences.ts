export interface NotificationPreferencesProps {
    pushEnabled?: boolean
    emailEnabled?: boolean
    inAppEnabled?: boolean
    smsEnabled?: boolean
    whatsappEnabled?: boolean
}

export class NotificationPreferences {
    constructor (
        public pushEnabled?: boolean,
        public emailEnabled?: boolean,
        public inAppEnabled?: boolean,
        public smsEnabled?: boolean,
        public whatsappEnabled?: boolean,
    ) {}

    static fromJSON (props: NotificationPreferencesProps): NotificationPreferences {
        return new NotificationPreferences(props.pushEnabled, props.emailEnabled, props.inAppEnabled, props.smsEnabled, props.whatsappEnabled)
    }

    toJSON (): NotificationPreferencesProps {
        return {
            pushEnabled: this.pushEnabled,
            emailEnabled: this.emailEnabled,
            inAppEnabled: this.inAppEnabled,
            smsEnabled: this.smsEnabled,
            whatsappEnabled: this.whatsappEnabled,
        }
    }
}
