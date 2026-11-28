import { createHash, pbkdf2Sync, randomBytes } from 'node:crypto'
import { getConfiguredCurrentEncryptionKey, getConfiguredEncryptionKeys, settingKey } from '../config'

export interface EncryptionKey {
    id: string
    material: string
    iterations?: number
}

export interface KeyProvider {
    current (): EncryptionKey
    get (id: string): EncryptionKey | undefined
}

export const MIN_KEY_LENGTH = 32

export const MIN_PASSPHRASE_LENGTH = 16

export const MIN_PASSPHRASE_ITERATIONS = 100_000

const KEY_ENV = /_ENCRYPTION_KEY_V(\d+)$/

export const generateEncryptionKey = (): string => randomBytes(32).toString('base64url')

export class SettingsKeyProvider implements KeyProvider {
    private keys (): Map<string, EncryptionKey> {
        const keys = new Map<string, EncryptionKey>()
        const suffix = settingKey('ENCRYPTION_KEY_V')

        for (const [name, value] of Object.entries(process.env)) {
            if (!name.startsWith(suffix) || !KEY_ENV.test(name) || !value) continue

            const id = name.slice(suffix.length)
            const iterations = Number(process.env[`${name}_ITERATIONS`]) || undefined
            keys.set(id, { id, material: value, ...(iterations ? { iterations } : {}) })
        }

        for (const [id, key] of Object.entries(getConfiguredEncryptionKeys())) keys.set(id, typeof key === 'string' ? { id, material: key } : { id, ...key })

        return keys
    }

    current (): EncryptionKey {
        const keys = this.keys()
        if (!keys.size) throw new Error(`[Crypto] There is no encryption key, set ${settingKey('ENCRYPTION_KEY_V1')} (generate one with generateEncryptionKey()) or configure encryptionKeys`)

        const chosen = getConfiguredCurrentEncryptionKey() ?? process.env[settingKey('ENCRYPTION_KEY_CURRENT')] ?? [...keys.keys()].sort((a, b) => Number(b) - Number(a))[0]
        const key = keys.get(String(chosen))
        if (!key) throw new Error(`[Crypto] The current encryption key V${chosen} is not set`)

        return key
    }

    get (id: string): EncryptionKey | undefined {
        return this.keys().get(id)
    }
}

let provider: KeyProvider = new SettingsKeyProvider()

export function setKeyProvider (replacement?: KeyProvider): void {
    provider = replacement ?? new SettingsKeyProvider()
}

export const getKeyProvider = (): KeyProvider => provider

const derived = new Map<string, Buffer>()

export function keyMaterial (key: EncryptionKey): Buffer {
    if (key.iterations === undefined) {
        if (key.material.length < MIN_KEY_LENGTH) throw new Error(`[Crypto] The encryption key V${key.id} has less than ${MIN_KEY_LENGTH} characters, generate one with generateEncryptionKey()`)

        return Buffer.from(key.material, 'utf8')
    }

    if (key.material.length < MIN_PASSPHRASE_LENGTH) throw new Error(`[Crypto] The passphrase of the encryption key V${key.id} has less than ${MIN_PASSPHRASE_LENGTH} characters`)
    if (key.iterations < MIN_PASSPHRASE_ITERATIONS) throw new Error(`[Crypto] The encryption key V${key.id} stretches a passphrase with less than ${MIN_PASSPHRASE_ITERATIONS} iterations`)

    const cacheKey = `${key.id}:${key.iterations}:${createHash('sha256').update(key.material).digest('hex')}`
    let material = derived.get(cacheKey)
    if (!material) {
        material = pbkdf2Sync(key.material, `nanosaas:key:${key.id}`, key.iterations, 32, 'sha256')
        derived.set(cacheKey, material)
    }

    return material
}
