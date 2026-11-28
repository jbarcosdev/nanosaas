import { CipherPurpose, DecryptionError, DecryptionFailure, KeyProvider, MIN_PASSPHRASE_ITERATIONS, decrypt, decryptConfigValue, encrypt, encryptConfigValue, generateEncryptionKey, isEncrypted, keyIdOf, setKeyProvider } from '@common/crypto'
import { configure, resetConfig } from '@common/config'

const context = 'integrations:6b0a:credentials.refreshToken'

const options = { purpose: CipherPurpose.DATA, context }

const failureOf = (fn: () => unknown): DecryptionFailure | undefined => {
    try {
        fn()
    } catch (error) {
        return error instanceof DecryptionError ? error.reason : undefined
    }

    return undefined
}

const KEY_1 = 'a-random-key-for-the-tests-0123456789abcdef'
const KEY_2 = generateEncryptionKey()

describe('the encrypted format', () => {
    afterEach(() => {
        resetConfig()
        setKeyProvider()
        delete process.env.OPENLOOPS_ENCRYPTION_KEY_V3
    })

    it('is ENC:v2, the id of the key and the data in base64url, and it comes back', () => {
        const value = encrypt('refresh-token-1', options)

        expect(value).toMatch(/^ENC:v2:1:[A-Za-z0-9_-]+$/)
        expect(isEncrypted(value)).toBe(true)
        expect(keyIdOf(value)).toBe('1')
        expect(decrypt(value, options)).toBe('refresh-token-1')
    })

    it('never gives the same text twice for the same value', () => {
        expect(encrypt('same', options)).not.toBe(encrypt('same', options))
    })

    it.each(['x', 'ñandú 🔐 contraseña', 'a'.repeat(5000), '{"json":true}\n\ttabs'])('keeps %j as it is', value => {
        expect(decrypt(encrypt(value, options), options)).toBe(value)
    })

    it('does not show the value in what it stores', () => {
        expect(encrypt('very-visible-secret', options)).not.toContain('very-visible-secret')
    })

    it('refuses to encrypt what is empty, without a context or that is not a text', () => {
        expect(() => encrypt('', options)).toThrow('empty')
        expect(() => encrypt(undefined as any, options)).toThrow('empty')
        expect(() => encrypt('x', { purpose: CipherPurpose.DATA, context: '' })).toThrow('context')
        expect(() => encrypt('x', { purpose: CipherPurpose.DATA, context: '   ' })).toThrow('context')
        expect(() => decrypt('ENC:v2:1:abc', { purpose: CipherPurpose.DATA, context: '' })).toThrow('context')
    })
})

describe('what a value is tied to', () => {
    it('only opens in the context where it was made', () => {
        const value = encrypt('secret', options)

        expect(failureOf(() => decrypt(value, { ...options, context: 'integrations:other:credentials.refreshToken' }))).toBe(DecryptionFailure.AUTHENTICATION_FAILED)
        expect(failureOf(() => decrypt(value, { ...options, context: `${context} ` }))).toBe(DecryptionFailure.AUTHENTICATION_FAILED)
    })

    it('only opens for the purpose it was made for, even with the same key', () => {
        const value = encrypt('secret', options)

        expect(failureOf(() => decrypt(value, { purpose: CipherPurpose.CONFIG, context }))).toBe(DecryptionFailure.AUTHENTICATION_FAILED)
    })

    it('does not open if one character of the data changes', () => {
        const value = encrypt('secret', options)
        const index = value.length - 3
        const changed = `${value.slice(0, index)}${value[index] === 'A' ? 'B' : 'A'}${value.slice(index + 1)}`

        expect(failureOf(() => decrypt(changed, options))).toBe(DecryptionFailure.AUTHENTICATION_FAILED)
    })

    it('does not open if the id of the key is changed to another one that exists', () => {
        configure({ encryptionKeys: { 2: KEY_2 }, currentEncryptionKey: '1' })

        expect(failureOf(() => decrypt(encrypt('secret', options).replace('ENC:v2:1:', 'ENC:v2:2:'), options))).toBe(DecryptionFailure.AUTHENTICATION_FAILED)
    })

    it('does not leak the value, the context or the key in the errors', () => {
        const value = encrypt('very-visible-secret', options)

        try {
            decrypt(value, { ...options, context: 'other:context' })
        } catch (error) {
            const text = JSON.stringify({ message: (error as Error).message, details: (error as DecryptionError).details })

            expect(text).not.toContain('very-visible-secret')
            expect(text).not.toContain('other:context')
            expect(text).not.toContain(KEY_1)
        }
    })

    it('ties the settings of a tenant to the tenant and to their name', () => {
        const value = encryptConfigValue('JWT_SECRET', 'jwt', { tenantId: 'agent-1' })

        expect(decryptConfigValue('JWT_SECRET', value, { tenantId: 'agent-1' })).toBe('jwt')
        expect(failureOf(() => decryptConfigValue('JWT_SECRET', value, { tenantId: 'agent-2' }))).toBe(DecryptionFailure.AUTHENTICATION_FAILED)
        expect(failureOf(() => decryptConfigValue('API_KEY', value, { tenantId: 'agent-1' }))).toBe(DecryptionFailure.AUTHENTICATION_FAILED)
        expect(failureOf(() => decryptConfigValue('JWT_SECRET', value))).toBe(DecryptionFailure.AUTHENTICATION_FAILED)
    })
})

describe('what is not in the format', () => {
    afterEach(() => resetConfig())

    it('is refused when it is plain text, unless the migration switch is on', () => {
        expect(failureOf(() => decrypt('plain-secret', options))).toBe(DecryptionFailure.NOT_ENCRYPTED)
        expect(failureOf(() => decrypt('', options))).toBe(DecryptionFailure.NOT_ENCRYPTED)
        expect(decrypt('plain-secret', { ...options, allowPlaintext: true })).toBe('plain-secret')

        configure({ allowPlaintext: true })
        expect(decrypt('plain-secret', options)).toBe('plain-secret')
        expect(failureOf(() => decrypt('', options))).toBe(DecryptionFailure.NOT_ENCRYPTED)
        expect(failureOf(() => decrypt('plain-secret', { ...options, allowPlaintext: false }))).toBe(DecryptionFailure.NOT_ENCRYPTED)
    })

    it.each(['ENC:v1:0a1b2c3d4e5f', 'ENC:0a1b2c3d4e5f', 'ENC:v2:0a1b2c3d4e5f', 'ENC:v7:abcdef'])('is told apart as an older format: %s', value => {
        expect(failureOf(() => decrypt(value, options))).toBe(DecryptionFailure.LEGACY_FORMAT)
    })

    it.each(['ENC:', 'ENC:???', 'ENC:v2:1:', 'ENC:v2:x:abc', 'ENC:v2:1:abc def'])('is an invalid format: %s', value => {
        expect(failureOf(() => decrypt(value, options))).toBe(DecryptionFailure.INVALID_FORMAT)
    })

    it('is too short to hold the salt, the nonce and the tag', () => {
        expect(failureOf(() => decrypt('ENC:v2:1:YWJj', options))).toBe(DecryptionFailure.INVALID_FORMAT)
    })

    it('uses a key that is not set', () => {
        expect(failureOf(() => decrypt(encrypt('s', options).replace('ENC:v2:1:', 'ENC:v2:9:'), options))).toBe(DecryptionFailure.UNKNOWN_KEY)
    })
})

describe('the keys', () => {
    afterEach(() => {
        resetConfig()
        setKeyProvider()
        delete process.env.OPENLOOPS_ENCRYPTION_KEY_V3
        delete process.env.NANOSAAS_ENCRYPTION_KEY_CURRENT
    })

    it('rotate: new values use the current key and the old ones still open while their key is there', () => {
        const old = encrypt('secret', options)
        configure({ encryptionKeys: { 2: KEY_2 } })
        const current = encrypt('secret', options)

        expect(keyIdOf(old)).toBe('1')
        expect(keyIdOf(current)).toBe('2')
        expect(decrypt(old, options)).toBe('secret')
        expect(decrypt(current, options)).toBe('secret')
    })

    it('can choose the current key, apart from the highest one', () => {
        configure({ encryptionKeys: { 2: KEY_2 }, currentEncryptionKey: '1' })

        expect(keyIdOf(encrypt('secret', options))).toBe('1')

        process.env.NANOSAAS_ENCRYPTION_KEY_CURRENT = '2'
        resetConfig()
        configure({ encryptionKeys: { 2: KEY_2 } })
        expect(keyIdOf(encrypt('secret', options))).toBe('2')
    })

    it('are read from the variables of the solution, with its prefix', () => {
        process.env.OPENLOOPS_ENCRYPTION_KEY_V3 = generateEncryptionKey()
        configure({ appName: 'openloops' })

        const value = encrypt('secret', options)

        expect(keyIdOf(value)).toBe('3')
        expect(decrypt(value, options)).toBe('secret')
    })

    it('are random enough: a short one is refused, and the generated ones are not', () => {
        configure({ encryptionKeys: { 5: 'too-short' } })

        expect(() => encrypt('secret', options)).toThrow('less than 32 characters')
        expect(generateEncryptionKey()).toHaveLength(43)
        expect(generateEncryptionKey()).not.toBe(generateEncryptionKey())
    })

    it('are refused when there is none, and say which variable to set', () => {
        configure({ appName: 'nothing-here' })

        expect(() => encrypt('secret', options)).toThrow('NOTHING_HERE_ENCRYPTION_KEY_V1')
    })

    it('can be a passphrase that is stretched once, and it does not open with another key', () => {
        configure({ encryptionKeys: { 1: { material: 'a passphrase that a person typed', iterations: MIN_PASSPHRASE_ITERATIONS } } })
        const value = encrypt('secret', options)

        expect(decrypt(value, options)).toBe('secret')
        expect(keyIdOf(value)).toBe('1')

        configure({ encryptionKeys: { 1: { material: 'another passphrase that a person typed', iterations: MIN_PASSPHRASE_ITERATIONS } } })
        expect(failureOf(() => decrypt(value, options))).toBe(DecryptionFailure.AUTHENTICATION_FAILED)
    })

    it('stretches a passphrase once, so the next values are as fast as any other', () => {
        configure({ encryptionKeys: { 1: { material: 'a passphrase that a person typed', iterations: 300_000 } } })
        encrypt('first', options)

        const start = process.hrtime.bigint()
        for (let attempt = 0; attempt < 200; attempt++) decrypt(encrypt('next', options), options)

        expect(Number(process.hrtime.bigint() - start) / 1e6).toBeLessThan(250)
    })

    it('refuses a passphrase that is short or stretched too little', () => {
        configure({ encryptionKeys: { 1: { material: 'short', iterations: MIN_PASSPHRASE_ITERATIONS } } })
        expect(() => encrypt('s', options)).toThrow('passphrase')

        configure({ encryptionKeys: { 1: { material: 'a passphrase that a person typed', iterations: 1000 } } })
        expect(() => encrypt('s', options)).toThrow('iterations')
    })

    it('can come from somewhere else, like a key service', () => {
        const provider: KeyProvider = { current: () => ({ id: '7', material: KEY_2 }), get: id => (id === '7' ? { id: '7', material: KEY_2 } : undefined) }
        setKeyProvider(provider)

        const value = encrypt('secret', options)

        expect(keyIdOf(value)).toBe('7')
        expect(decrypt(value, options)).toBe('secret')
    })

    it('is fast: an encryption and a decryption take a few microseconds, not milliseconds', () => {
        const start = process.hrtime.bigint()
        for (let attempt = 0; attempt < 2000; attempt++) decrypt(encrypt('refresh-token-value', options), options)

        expect(Number(process.hrtime.bigint() - start) / 1e6 / 2000).toBeLessThan(0.5)
    })
})
