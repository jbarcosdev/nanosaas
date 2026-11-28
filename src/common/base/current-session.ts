import { getCountry, getTimezone } from 'iso-data'

/** @deprecated Use RequestContext. Removed in 0.3.0. */
export class CurrentSession {
    constructor (
        public clientType?: ClientType,
        public environment?: ClientEnvironment,
        public app?: {
            id?: string
            name?: string
            version?: string
        },
        public device?: {
            id?: string
            os?: string
            brand?: string
            model?: string
            osVersion?: string
            modelVersion?: string
            platform?: DevicePlatform
            screen?: DeviceScreen
        },
        public preferences?: {
            appTheme?: string
            locale?: string
        },
        public location?: {
            timezone?: string
            country?: string
        },
        public request?: {
            id?: string
            path?: string
            ipAddress?: string
            userAgent?: string
        },
    ){}

    public get language (): string | undefined {
        return this.preferences?.locale?.split('_')[0]
    }

    public get timezoneOffset (): number | undefined {
        return getTimezone(this.location?.timezone)?.offset
    }

    public get currencyCode (): string | undefined {
        return getCountry(this.location?.country)?.currency.isoCode
    }

    static fromJSON (json: CurrentSessionProps): CurrentSession {
        return new CurrentSession(
            json.clientType,
            json.environment,
            json.app,
            json.device,
            json.preferences,
            json.location,
            json.request,
        )
    }

    toJson (): CurrentSessionProps {
        return {
            clientType: this.clientType,
            environment: this.environment,
            app: this.app,
            device: this.device,
            preferences: this.preferences,
            location: this.location,
            request: this.request,
        }
    }

    static fromRequest (request: {
        path?: string
        ipAddress?: string
        userAgent?: string
        requestId?: string
        xCurrentSessionHeader: string
    }): CurrentSession {
        let xCurrentSessionHeaderObj = {}
        try {
            xCurrentSessionHeaderObj = JSON.parse(request.xCurrentSessionHeader || '{}')
        } catch (error) {
            xCurrentSessionHeaderObj = {}
        }

        const session = CurrentSession.fromJSON(xCurrentSessionHeaderObj)

        session.request = {
            ...session.request,
            id: request.requestId,
            path: request.path,
            ipAddress: request.ipAddress,
            userAgent: request.userAgent,
        }

        session.location = session.location?.timezone ? {
            ...session.location,
            country: getTimezone(session.location?.timezone)?.countryCode,
        } : session.location

        return session
    }
}

/** @deprecated Use RequestContextProps. Removed in 0.3.0. */
export interface CurrentSessionProps {
    clientType?: ClientType
    environment?: ClientEnvironment

    app?: {
        id?: string
        name?: string
        version?: string
    },

    device?: {
        id?: string
        os?: string
        brand?: string
        model?: string
        osVersion?: string
        modelVersion?: string
        platform?: DevicePlatform
        screen?: DeviceScreen
    },

    preferences?: {
        appTheme?: string
        locale?: string
    },

    location?: {
        timezone?: string
        country?: string
    }

    request?: {
        id?: string
        path?: string
        ipAddress?: string
        userAgent?: string
    }
}

export interface DeviceScreen {
    width: number
    height: number
    pixelRatio: number
}

export enum ClientType {
    WEB = 'web',
    MOBILE = 'mobile',
    DESKTOP = 'desktop',
    API = 'api',
}

export enum ClientEnvironment {
    PRODUCTION = 'production',
    STAGING = 'staging',
    DEVELOPMENT = 'development',
}

export enum DevicePlatform {
    SMARTPHONE = 'smartphone',
    TABLET = 'tablet',
    IPAD = 'ipad',
    SMARTWATCH = 'smartwatch',
    DESKTOP = 'desktop',
    LAPTOP = 'laptop',
    TV = 'tv',
}
