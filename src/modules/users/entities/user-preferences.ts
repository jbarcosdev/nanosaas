import { NotificationPreferences, NotificationPreferencesProps } from './user-notification-preferences'
import { ReportPreferences, ReportPreferencesProps } from './user-report-preferences'
import { Country, CountryProps } from './user-country'
import { Currency, CurrencyProps } from './user-currency'
import { Timezone, TimezoneProps } from './user-timezone'
import { Language, LanguageProps } from './user-language'
import { UserExtensionLocation, userExtensions } from '../helpers/user-extensions'

export interface UserPreferencesProps {
    notifications?: NotificationPreferencesProps
    reports?: ReportPreferencesProps
    country?: CountryProps
    currency?: CurrencyProps
    timezone?: TimezoneProps
    language?: LanguageProps
    [extra: string]: unknown
}

const KNOWN_KEYS = ['notifications', 'reports', 'country', 'currency', 'timezone', 'language']

export class UserPreferences {
    [extra: string]: any

    constructor (
        public notifications?: NotificationPreferences,
        public reports?: ReportPreferences,
        public country?: Country,
        public currency?: Currency,
        public timezone?: Timezone,
        public language?: Language,
    ) {}

    static fromJSON (props: UserPreferencesProps): UserPreferences {
        const preferences = new UserPreferences(
            props.notifications && NotificationPreferences.fromJSON(props.notifications),
            props.reports && ReportPreferences.fromJSON(props.reports),
            props.country && Country.fromJSON(props.country),
            props.currency && Currency.fromJSON(props.currency),
            props.timezone && Timezone.fromJSON(props.timezone),
            props.language && Language.fromJSON(props.language),
        )

        for (const [key, value] of Object.entries(props)) {
            if (KNOWN_KEYS.includes(key) || value === undefined) continue

            const extension = userExtensions.get(key, UserExtensionLocation.PREFERENCES)
            preferences[key] = extension && value !== null ? extension.fromJSON(value) : value
        }

        return preferences
    }

    toJSON (): UserPreferencesProps {
        const extras = Object.fromEntries(Object.keys(this).filter(key => !KNOWN_KEYS.includes(key) && this[key] !== undefined).map(key => {
            const extension = userExtensions.get(key, UserExtensionLocation.PREFERENCES)

            return [key, extension ? extension.toJSON(this[key]) : this[key]]
        }))

        return {
            ...extras,
            notifications: this.notifications?.toJSON(),
            reports: this.reports?.toJSON(),
            country: this.country?.toJSON(),
            currency: this.currency?.toJSON(),
            timezone: this.timezone?.toJSON(),
            language: this.language?.toJSON(),
        }
    }
}
