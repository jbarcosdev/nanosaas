import { getCountry, getTimezone } from 'iso-data'
import { Situation } from '@common/base/request-context'
import { getDefaultLanguage, getSupportedLanguages } from '@common/config'
import { UserPreferencesProps } from '../entities/user-preferences'

const LOCALE_SEPARATOR = /[-_]/

const languageOf = (locale?: string): string => {
    const code = locale?.split(LOCALE_SEPARATOR)[0]?.toLowerCase() ?? ''

    return getSupportedLanguages().includes(code) ? code : getDefaultLanguage()
}

export const buildDefaultPreferences = (situation?: Situation): UserPreferencesProps => {
    const timezone = situation?.timezone ? getTimezone(situation.timezone) : undefined
    const country = timezone?.countryCode ? getCountry(timezone.countryCode) : undefined
    const currency = country?.currency?.isoCode

    return {
        language: { isoCode: languageOf(situation?.locale) },
        ...(timezone ? { timezone: { ianaIdentifier: timezone.id } } : {}),
        ...(country ? { country: { isoCode: country.isoCode } } : {}),
        ...(currency ? { currency: { isoCode: currency } } : {}),
    }
}

export const withDefaultPreferences = (preferences: UserPreferencesProps | undefined, situation?: Situation): UserPreferencesProps => {
    const defaults = buildDefaultPreferences(situation)
    const given = preferences ?? {}

    return {
        ...given,
        language: given.language?.isoCode ? given.language : defaults.language,
        timezone: given.timezone?.ianaIdentifier ? given.timezone : defaults.timezone,
        country: given.country?.isoCode ? given.country : defaults.country,
        currency: given.currency?.isoCode ? given.currency : defaults.currency,
    }
}
