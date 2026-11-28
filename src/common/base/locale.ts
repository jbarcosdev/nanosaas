import { getCountry, getTimezone } from 'iso-data'
import { RequestContext, Situation } from './request-context'

export interface LocaleName {
    isoCode: string
    name?: string
    localName?: string
}

export interface LocaleInfo {
    country: LocaleName
    language?: LocaleName
    currency?: LocaleName & { symbol?: string }
    timezone?: { id: string, offset?: number }
}

export const localeOf = (source?: RequestContext | Situation | string): LocaleInfo => {
    const id = typeof source === 'string' ? source : source instanceof RequestContext ? source.situation.timezone : source?.timezone
    const timezone = id ? getTimezone(id) : undefined
    const country = timezone?.countryCode ? getCountry(timezone.countryCode) : undefined

    if (!timezone || !country) return { country: { isoCode: '' } }

    return {
        country: { isoCode: country.isoCode, name: country.name, localName: country.nativeName },
        language: { isoCode: country.language.isoCode, name: country.language.name, localName: country.language.nativeName },
        currency: { isoCode: country.currency.isoCode, name: country.currency.name, localName: country.currency.nativeName, symbol: country.currency.symbol },
        timezone: { id: timezone.id, offset: timezone.offset },
    }
}
