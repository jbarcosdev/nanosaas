import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto'
import { getAllowPlaintext } from '../config'
import { DecryptionError, DecryptionFailure } from './errors'
import { EncryptionKey, getKeyProvider, keyMaterial } from './key-ring'

export enum CipherPurpose {
    CONFIG = 'config',
    DATA = 'data',
}

export interface CipherOptions {
    purpose: CipherPurpose
    context: string
}

export interface DecryptOptions extends CipherOptions {
    allowPlaintext?: boolean
}

const PREFIX = 'ENC:'

const FORMAT = /^ENC:v2:(\d+):([A-Za-z0-9_-]+)$/

const LEGACY = /^ENC:(v\d+:)?[0-9a-fA-F]+$/

const SALT_LENGTH = 16

const NONCE_LENGTH = 12

const TAG_LENGTH = 16

const subKey = (key: EncryptionKey, salt: Buffer, purpose: CipherPurpose): Buffer => Buffer.from(hkdfSync('sha256', keyMaterial(key), salt, `nanosaas:v2:${purpose}`, 32))

const assertContext = (context: string): void => {
    if (typeof context !== 'string' || !context.trim()) throw new Error('[Crypto] A context is required, it ties the value to what it belongs to')
}

export const isEncrypted = (value: unknown): value is string => typeof value === 'string' && value.startsWith(PREFIX)

export const keyIdOf = (value: string): string | undefined => FORMAT.exec(value)?.[1]

export function encrypt (value: string, options: CipherOptions): string {
    if (typeof value !== 'string' || !value) throw new Error('[Crypto] Value to encrypt cannot be empty')
    assertContext(options.context)

    const key = getKeyProvider().current()
    const salt = randomBytes(SALT_LENGTH)
    const nonce = randomBytes(NONCE_LENGTH)
    const cipher = createCipheriv('aes-256-gcm', subKey(key, salt, options.purpose), nonce, { authTagLength: TAG_LENGTH })
    cipher.setAAD(Buffer.from(options.context, 'utf8'))
    const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])

    return `${PREFIX}v2:${key.id}:${Buffer.concat([salt, nonce, data, cipher.getAuthTag()]).toString('base64url')}`
}

export function decrypt (value: string, options: DecryptOptions): string {
    assertContext(options.context)

    if (!isEncrypted(value)) {
        if (typeof value === 'string' && value && (options.allowPlaintext ?? getAllowPlaintext())) return value

        throw new DecryptionError(DecryptionFailure.NOT_ENCRYPTED, '[Crypto] The value is not encrypted')
    }

    const match = FORMAT.exec(value)
    if (!match) {
        throw LEGACY.test(value)
            ? new DecryptionError(DecryptionFailure.LEGACY_FORMAT, '[Crypto] The value uses a format of an older version, migrate it (see the migration guide)')
            : new DecryptionError(DecryptionFailure.INVALID_FORMAT, '[Crypto] The encrypted value has an invalid format')
    }

    const [, keyId, encoded] = match
    const key = getKeyProvider().get(keyId)
    if (!key) throw new DecryptionError(DecryptionFailure.UNKNOWN_KEY, `[Crypto] The encryption key V${keyId} is not set`, { keyId })

    const bytes = Buffer.from(encoded, 'base64url')
    if (bytes.length <= SALT_LENGTH + NONCE_LENGTH + TAG_LENGTH) throw new DecryptionError(DecryptionFailure.INVALID_FORMAT, '[Crypto] The encrypted value is too short')

    const salt = bytes.subarray(0, SALT_LENGTH)
    const nonce = bytes.subarray(SALT_LENGTH, SALT_LENGTH + NONCE_LENGTH)
    const tag = bytes.subarray(bytes.length - TAG_LENGTH)
    const data = bytes.subarray(SALT_LENGTH + NONCE_LENGTH, bytes.length - TAG_LENGTH)

    try {
        const decipher = createDecipheriv('aes-256-gcm', subKey(key, salt, options.purpose), nonce, { authTagLength: TAG_LENGTH })
        decipher.setAAD(Buffer.from(options.context, 'utf8'))
        decipher.setAuthTag(tag)

        return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8')
    } catch {
        throw new DecryptionError(DecryptionFailure.AUTHENTICATION_FAILED, '[Crypto] The value could not be decrypted: another key, another context or a value that was changed', { keyId })
    }
}
