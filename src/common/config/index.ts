import { secretManager } from '../utils/secret-manager'
import { getContextConfigs } from '../utils/config-context'

export interface NanosaasConfig {
    appName?: string
    apiKeyPrefix?: string
    collectionPrefix?: string
    envPrefix?: string
    dbUri?: string
    dbName?: string
    tokenIssuer?: string
    tokenKeyVersion?: number
    apiBaseUrl?: string
    encryptionKeys?: Record<string, string | { material: string, iterations?: number }>
    currentEncryptionKey?: string
    allowPlaintext?: boolean
    supportedLanguages?: string[]
    defaultLanguage?: string
    membershipCacheTtlSeconds?: number
    personalOrganization?: boolean
    accessTokenTtlSeconds?: number
    refreshTokenTtlDays?: number
    refreshTokenMaxAgeDays?: number
}

export const DEFAULT_APP_NAME = 'nanosaas'

export const DEFAULT_LANGUAGE = 'en'

export const DEFAULT_MEMBERSHIP_CACHE_TTL_SECONDS = 30

export const DEFAULT_TOKEN_KEY_VERSION = 1

export const DEFAULT_ACCESS_TOKEN_TTL_SECONDS = 60 * 60

export const DEFAULT_REFRESH_TOKEN_TTL_DAYS = 30

export const DEFAULT_REFRESH_TOKEN_MAX_AGE_DAYS = 90

let current: NanosaasConfig = {}

export function configure (config: NanosaasConfig): void {
    current = { ...current, ...config }
}

export function resetConfig (): void {
    current = {}
}

export const getAppName = (): string => current.appName?.trim() || DEFAULT_APP_NAME

export const getEnvPrefix = (): string => current.envPrefix || getAppName().toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '')

export const settingKey = (name: string): string => `${getEnvPrefix()}_${name}`

const resolve = (name: string, configured?: string): string | undefined => {
    const key = settingKey(name)

    if (getContextConfigs()) return secretManager.get(key) || configured || undefined

    return configured || secretManager.get(key) || undefined
}

export const getDatabaseUri = (): string | undefined => resolve('DB_URI', current.dbUri)

export const getDatabaseName = (): string => resolve('DB_NAME', current.dbName) ?? getAppName()

export const getTokenIssuer = (): string => resolve('TOKEN_ISSUER', current.tokenIssuer) ?? getAppName()

export const getTokenKeyVersion = (): number => Number(resolve('TOKEN_KEY_VERSION', current.tokenKeyVersion?.toString())) || DEFAULT_TOKEN_KEY_VERSION

const API_KEY_PREFIX = /^[A-Za-z0-9]+(_[A-Za-z0-9]+)*$/

export const getApiKeyPrefix = (): string => {
    const prefix = resolve('API_KEY_PREFIX', current.apiKeyPrefix) ?? getAppName().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
    if (!API_KEY_PREFIX.test(prefix)) throw new Error(`[Config] The prefix of the api keys can only have letters, numbers and underscores between them: ${prefix}`)

    return prefix
}

export const getApiBaseUrl = (): string => (resolve('API_BASE_URL', current.apiBaseUrl) ?? '').replace(/\/$/, '')


export const getDefaultLanguage = (): string => current.defaultLanguage || DEFAULT_LANGUAGE

export const getSupportedLanguages = (): string[] => current.supportedLanguages?.length ? current.supportedLanguages : [getDefaultLanguage()]

const positiveSetting = (name: string, configured: number | undefined, fallback: number): number => {
    const raw = resolve(name, configured?.toString())
    if (raw === undefined) return fallback

    const value = Number(raw)
    if (!Number.isFinite(value) || value <= 0) throw new Error(`[Config] ${settingKey(name)} must be a number greater than zero: ${raw}`)

    return value
}

export const getAccessTokenTtlSeconds = (): number => positiveSetting('ACCESS_TOKEN_TTL_SECONDS', current.accessTokenTtlSeconds, DEFAULT_ACCESS_TOKEN_TTL_SECONDS)

export const getRefreshTokenTtlDays = (): number => positiveSetting('REFRESH_TOKEN_TTL_DAYS', current.refreshTokenTtlDays, DEFAULT_REFRESH_TOKEN_TTL_DAYS)

export const getRefreshTokenMaxAgeDays = (): number => positiveSetting('REFRESH_TOKEN_MAX_AGE_DAYS', current.refreshTokenMaxAgeDays, DEFAULT_REFRESH_TOKEN_MAX_AGE_DAYS)

export const getMembershipCacheTtlSeconds = (): number => current.membershipCacheTtlSeconds ?? DEFAULT_MEMBERSHIP_CACHE_TTL_SECONDS

export const getPersonalOrganization = (): boolean => {
    const value = resolve('PERSONAL_ORGANIZATION')
    if (value !== undefined) return value.trim().toLowerCase() !== 'false'

    return current.personalOrganization ?? true
}

const COLLECTION_PREFIX = /^[A-Za-z0-9_]*$/

export const getCollectionPrefix = (): string => {
    const prefix = resolve('COLLECTION_PREFIX', current.collectionPrefix) ?? ''
    if (!COLLECTION_PREFIX.test(prefix)) throw new Error(`[Config] The collection prefix can only have letters, numbers and underscores: ${prefix}`)

    return prefix
}

export const getConfiguredEncryptionKeys = (): Record<string, string | { material: string, iterations?: number }> => ({ ...current.encryptionKeys })

export const getConfiguredCurrentEncryptionKey = (): string | undefined => current.currentEncryptionKey

export const getAllowPlaintext = (): boolean => current.allowPlaintext === true
