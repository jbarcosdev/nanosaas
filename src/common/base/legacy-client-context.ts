export interface LegacyClientContext {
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
