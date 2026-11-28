import { decryptConfigValue } from '../crypto/contexts'
import { isEncrypted } from '../crypto/cipher'
import { getContextConfigs, getContextTenantId } from './config-context'

export class SecretManager {
    private static instance: SecretManager
    private envCache = new Map<string, string>()
    private contextCache = new WeakMap<object, Map<string, string>>()

    static getInstance (): SecretManager {
        if (!SecretManager.instance) SecretManager.instance = new SecretManager()

        return SecretManager.instance
    }

    private constructor () {}

    get (name: string): string {
        const configs = getContextConfigs()
        const cache = configs ? this.cacheOf(configs) : this.envCache

        const cached = cache.get(name)
        if (cached !== undefined) return cached

        const raw = (configs ? configs[name] : process.env[name]) ?? ''
        const value = isEncrypted(raw) ? decryptConfigValue(name, raw, { tenantId: getContextTenantId() }) : raw

        cache.set(name, value)

        return value
    }

    private cacheOf (configs: object): Map<string, string> {
        let cache = this.contextCache.get(configs)
        if (!cache) {
            cache = new Map()
            this.contextCache.set(configs, cache)
        }

        return cache
    }
}

export const secretManager = SecretManager.getInstance()
