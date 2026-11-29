import { getCountry, getTimezone } from 'iso-data'
import { ClientEnvironment, ClientType, LegacyClientContext, DevicePlatform, DeviceScreen } from './legacy-client-context'

export interface ClientInfo {
    type?: ClientType
    environment?: ClientEnvironment
    app?: { id?: string, name?: string, version?: string }
    device?: {
        id?: string
        os?: string
        brand?: string
        model?: string
        osVersion?: string
        modelVersion?: string
        platform?: DevicePlatform
        screen?: DeviceScreen
    }
}

export interface Situation {
    timezone?: string
    country?: string
    locale?: string
    theme?: string
}

export interface RequestInfo {
    id?: string
    method?: string
    path?: string
    ip?: string
    userAgent?: string
}

export interface RequestContextProps {
    client?: ClientInfo
    situation?: Situation
    request?: RequestInfo
}

const LOCALE_SEPARATOR = /[-_]/

const LEGACY_KEYS = ['clientType', 'environment', 'app', 'device', 'preferences', 'location']

const isPlainObject = (value: unknown): value is Record<string, any> => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

export class RequestContext {
    constructor (
        public client: ClientInfo = {},
        public situation: Situation = {},
        public request: RequestInfo = {},
    ) {}

    get language (): string | undefined {
        return this.situation.locale?.split(LOCALE_SEPARATOR)[0]?.toLowerCase() || undefined
    }

    get timezoneOffset (): number | undefined {
        return getTimezone(this.situation.timezone)?.offset
    }

    toJSON (): RequestContextProps {
        return { client: this.client, situation: this.situation, request: this.request }
    }

    static fromJSON (props: RequestContextProps = {}): RequestContext {
        return new RequestContext({ ...props.client }, { ...props.situation }, { ...props.request })
    }

    toLegacy (): LegacyClientContext {
        return {
            clientType: this.client.type,
            environment: this.client.environment,
            app: this.client.app,
            device: this.client.device,
            preferences: { locale: this.situation.locale, appTheme: this.situation.theme },
            location: { timezone: this.situation.timezone, country: this.situation.country },
            request: { id: this.request.id, path: this.request.path, ipAddress: this.request.ip, userAgent: this.request.userAgent },
        }
    }

    static fromLegacy (legacy: LegacyClientContext = {}): RequestContext {
        return new RequestContext(
            { type: legacy.clientType, environment: legacy.environment, app: legacy.app, device: legacy.device },
            { timezone: legacy.location?.timezone, country: legacy.location?.country, locale: legacy.preferences?.locale, theme: legacy.preferences?.appTheme },
            { ...legacy.request },
        )
    }

    static fromHeader (raw: string | undefined, observed: RequestInfo = {}): RequestContext {
        let parsed: unknown = {}
        try {
            parsed = JSON.parse(raw || '{}')
        } catch {
            parsed = {}
        }

        const reported = isPlainObject(parsed) ? parsed : {}
        const isLegacy = LEGACY_KEYS.some(key => key in reported)
        const context = isLegacy ? RequestContext.fromLegacy(reported as LegacyClientContext) : RequestContext.fromJSON(reported as RequestContextProps)

        context.request = { ...observed }
        if (context.situation.timezone && !context.situation.country) context.situation.country = getTimezone(context.situation.timezone)?.countryCode

        return context
    }

    static countryOf (timezone?: string): string | undefined {
        const code = getTimezone(timezone)?.countryCode

        return code ? getCountry(code)?.isoCode : undefined
    }
}
