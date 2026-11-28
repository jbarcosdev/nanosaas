export enum DecryptionFailure {
    NOT_ENCRYPTED = 'not_encrypted',
    LEGACY_FORMAT = 'legacy_format',
    INVALID_FORMAT = 'invalid_format',
    UNKNOWN_KEY = 'unknown_key',
    AUTHENTICATION_FAILED = 'authentication_failed',
}

export class DecryptionError extends Error {
    constructor (readonly reason: DecryptionFailure, message: string, readonly details: Record<string, unknown> = {}) {
        super(message)
        this.name = 'DecryptionError'
    }
}
