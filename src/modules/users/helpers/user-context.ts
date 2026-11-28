import { RequestContext, Situation } from '@common/base/request-context'
import { UserPreferencesProps } from '../entities/user-preferences'

export interface UserContext {
    home: {
        language?: string
        timezone?: string
        country?: string
        currency?: string
    }
    now: {
        timezone?: string
        country?: string
        locale?: string
        localTime?: string
        utcNow: string
    }
    away: boolean
}

const localTimeOf = (timezone: string | undefined, at: Date): string | undefined => {
    if (!timezone) return undefined

    try {
        return at.toLocaleString('sv-SE', { timeZone: timezone })
    } catch {
        return undefined
    }
}

export const buildUserContext = (preferences: UserPreferencesProps | undefined, situation: Situation | RequestContext | undefined, at: Date = new Date()): UserContext => {
    const now = situation instanceof RequestContext ? situation.situation : situation ?? {}
    const home = {
        language: preferences?.language?.isoCode,
        timezone: preferences?.timezone?.ianaIdentifier,
        country: preferences?.country?.isoCode,
        currency: preferences?.currency?.isoCode,
    }
    const countryDiffers = Boolean(home.country && now.country && home.country !== now.country)
    const timezoneDiffers = Boolean(home.timezone && now.timezone && home.timezone !== now.timezone)

    return {
        home,
        now: { timezone: now.timezone, country: now.country, locale: now.locale, localTime: localTimeOf(now.timezone, at), utcNow: at.toISOString() },
        away: countryDiffers || timezoneDiffers,
    }
}
