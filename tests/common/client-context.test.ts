import { readCurrentSession, readRequestContext } from '@common/http/client-context'
import { RequestContext } from '@common/base/request-context'
import { buildDefaultPreferences, withDefaultPreferences } from '@modules/users/helpers/default-preferences'
import { buildUserContext } from '@modules/users/helpers/user-context'
import { localeOf } from '@common/base/locale'
import { configure, resetConfig } from '@common/config'

const nested = JSON.stringify({ client: { app: { version: '2.0.3' }, device: { os: 'iOS' } }, situation: { timezone: 'America/Bogota', locale: 'es-CO', theme: 'dark' } })
const legacy = JSON.stringify({ app: { version: '2.0.3' }, device: { os: 'iOS' }, location: { timezone: 'America/Bogota' }, preferences: { locale: 'es_CO', appTheme: 'dark' } })
const base = { method: 'GET', path: '/me', ip: '1.2.3.4', requestId: 'req-1' }

describe('request context', () => {
    afterEach(() => resetConfig())

    it('reads the x-client-context header into its three parts, with what the server saw of the request', () => {
        const context = readRequestContext({ ...base, headers: { 'x-client-context': nested, 'user-agent': 'jest' } })

        expect(context.client).toMatchObject({ app: { version: '2.0.3' }, device: { os: 'iOS' } })
        expect(context.situation).toMatchObject({ timezone: 'America/Bogota', locale: 'es-CO', theme: 'dark', country: 'CO' })
        expect(context.request).toEqual({ id: 'req-1', method: 'GET', path: '/me', ip: '1.2.3.4', userAgent: 'jest' })
        expect(context.language).toBe('es')
    })

    it('reads the flat shape of the old clients into the same three parts', () => {
        const context = readRequestContext({ ...base, headers: { 'x-current-session': legacy } })

        expect(context.client.app?.version).toBe('2.0.3')
        expect(context.situation).toMatchObject({ timezone: 'America/Bogota', locale: 'es_CO', theme: 'dark', country: 'CO' })
        expect(context.language).toBe('es')
    })

    it('prefers the new header over the old one', () => {
        const context = readRequestContext({ ...base, headers: { 'x-client-context': JSON.stringify({ client: { app: { version: '3' } } }), 'x-current-session': legacy } })

        expect(context.client.app?.version).toBe('3')
    })

    it('never trusts the request data that the client sends: the server writes it', () => {
        const forged = JSON.stringify({ client: {}, request: { ip: '6.6.6.6', userAgent: 'forged' } })

        expect(readRequestContext({ ...base, headers: { 'x-client-context': forged } }).request).toMatchObject({ ip: '1.2.3.4', id: 'req-1' })
        expect(readRequestContext({ ...base, ip: 'unknown', headers: {} }).request.ip).toBeUndefined()
    })

    it('answers an empty context when the header is missing, is not json or is not an object', () => {
        for (const header of [undefined, '{no', '[]', 'null', '7']) expect(readRequestContext({ ...base, headers: header ? { 'x-client-context': header } : {} }).client).toEqual({})
    })

    it('keeps the deprecated session reader working', () => {
        const session = readCurrentSession({ ...base, headers: { 'x-current-session': legacy } })

        expect(session.app?.version).toBe('2.0.3')
        expect(session.location?.country).toBe('CO')
    })

    it('turns the session of the old shape into the new one', () => {
        const context = RequestContext.fromLegacy({ clientType: 'mobile' as any, location: { timezone: 'Asia/Dubai' }, preferences: { locale: 'en-AE' } })

        expect(context.client.type).toBe('mobile')
        expect(context.situation).toMatchObject({ timezone: 'Asia/Dubai', locale: 'en-AE' })
    })
})

describe('default preferences', () => {
    afterEach(() => resetConfig())

    it('seeds timezone, country, currency and language from the situation of the first request', () => {
        configure({ supportedLanguages: ['en', 'es'], defaultLanguage: 'en' })
        const context = RequestContext.fromHeader(nested)

        expect(buildDefaultPreferences(context.situation)).toEqual({ language: { isoCode: 'es' }, timezone: { ianaIdentifier: 'America/Bogota' }, country: { isoCode: 'CO' }, currency: { isoCode: 'COP' } })
    })

    it('falls back to the default language when the locale is not supported', () => {
        expect(buildDefaultPreferences({ locale: 'fr-FR' }).language).toEqual({ isoCode: 'en' })
    })

    it('keeps what the client sent and fills only the missing preferences', () => {
        const preferences = withDefaultPreferences({ language: { isoCode: 'en' } }, { timezone: 'America/Bogota' })

        expect(preferences.language).toEqual({ isoCode: 'en' })
        expect(preferences.country).toEqual({ isoCode: 'CO' })
    })
})

describe('user context for an agent', () => {
    const at = new Date('2026-11-28T12:00:00Z')
    const home = { language: { isoCode: 'en' }, timezone: { ianaIdentifier: 'America/New_York' }, country: { isoCode: 'US' }, currency: { isoCode: 'USD' } }

    it('tells apart where the user lives, from the preferences, and where they are now, from the request', () => {
        const context = buildUserContext(home, { timezone: 'Asia/Dubai', country: 'AE', locale: 'en-AE' }, at)

        expect(context.home).toEqual({ language: 'en', timezone: 'America/New_York', country: 'US', currency: 'USD' })
        expect(context.now).toMatchObject({ timezone: 'Asia/Dubai', country: 'AE', locale: 'en-AE', utcNow: '2026-11-28T12:00:00.000Z', localTime: '2026-11-28 16:00:00' })
        expect(context.away).toBe(true)
    })

    it('is not away when the situation matches the preferences, or when it is not known', () => {
        expect(buildUserContext(home, { timezone: 'America/New_York', country: 'US' }, at).away).toBe(false)
        expect(buildUserContext(home, undefined, at).away).toBe(false)
        expect(buildUserContext(undefined, { timezone: 'Asia/Dubai' }, at).away).toBe(false)
    })

    it('accepts the request context and survives a timezone that does not exist', () => {
        const context = buildUserContext(home, RequestContext.fromHeader(JSON.stringify({ situation: { timezone: 'Mars/Olympus' } })), at)

        expect(context.now.localTime).toBeUndefined()
        expect(context.now.timezone).toBe('Mars/Olympus')
    })
})

describe('locale of the place', () => {
    it('answers the country, language and currency of the country of the IANA timezone, with their names', () => {
        const locale = localeOf('America/Bogota')

        expect(locale.country).toEqual({ isoCode: 'CO', name: 'Colombia', localName: 'Colombia' })
        expect(locale.language).toEqual({ isoCode: 'es', name: 'Spanish', localName: 'Español' })
        expect(locale.currency).toEqual({ isoCode: 'COP', name: 'Colombian Peso', localName: 'Peso colombiano', symbol: '$' })
        expect(locale.timezone).toEqual({ id: 'America/Bogota', offset: -300 })
    })

    it('tells apart the countries that share the offset, because the IANA names belong to one country', () => {
        expect(localeOf('America/Guayaquil').country.isoCode).toBe('EC')
        expect(localeOf('America/Lima').country.isoCode).toBe('PE')
        expect(localeOf('America/New_York').country.isoCode).toBe('US')
        expect(localeOf('America/Argentina/Buenos_Aires').country.isoCode).toBe('AR')
    })

    it('reads the timezone from the request context or from the situation', () => {
        const context = RequestContext.fromHeader(JSON.stringify({ situation: { timezone: 'Asia/Dubai' } }))

        expect(localeOf(context).country.isoCode).toBe('AE')
        expect(localeOf({ timezone: 'Asia/Dubai' }).currency?.isoCode).toBe('AED')
    })

    it('answers an empty country, as sofi does, when the timezone is missing or does not exist', () => {
        for (const source of [undefined, '', 'Nowhere/Land', {}, RequestContext.fromHeader('{}')]) expect(localeOf(source as any)).toEqual({ country: { isoCode: '' } })
    })
})
