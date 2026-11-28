import { createHash } from 'node:crypto'
import jwt, { SignOptions } from 'jsonwebtoken'
import { getTokenIssuer, getTokenKeyVersion } from '@common/config'
import { secretManager } from '@common/utils/secret-manager'
import { ErrorMessage } from '@common/error'

export const SESSION_AUDIENCE = 'session'
export const PASSWORD_RESET_AUDIENCE = 'password-reset'

export type TokenFailure = 'invalid' | 'expired'

export class TokenError extends Error {
    constructor (readonly reason: TokenFailure) {
        super(`The token is ${reason}`)
        this.name = 'TokenError'
    }
}

export interface TokenClaims {
    sub: string
    iss: string
    aud: string
    iat: number
    exp?: number
    expiresAt?: Date
    jti?: string
    [claim: string]: unknown
}

export interface SignTokenParams {
    audience: string
    subject: string
    expiresIn?: string | number
    jti?: string
    claims?: Record<string, unknown>
}

const DURATION = /^[1-9]\d*[smhdw]$/

const KEY_ID_PREFIX = 'v'

const LEGACY_KEY_VERSION = 1

const keyFor = (version: number): string => {
    const value = secretManager.get(`JWT_SECRET_V${version}`) || (version === LEGACY_KEY_VERSION ? secretManager.get('JWT_SECRET') : '')
    if (!value) throw new Error(ErrorMessage.JWT_SECRET_NOT_FOUND)

    return value
}

const versionOf = (kid?: string): number => {
    const version = Number(kid?.startsWith(KEY_ID_PREFIX) ? kid.slice(KEY_ID_PREFIX.length) : NaN)

    return Number.isInteger(version) && version > 0 ? version : LEGACY_KEY_VERSION
}

export function signToken (params: SignTokenParams): { token: string, expiresAt?: Date } {
    const { audience, subject, expiresIn, jti, claims } = params

    if (typeof expiresIn === 'string' && !DURATION.test(expiresIn)) throw new Error('The expiration must be a positive duration such as 30m, 12h, 30d or 2w')

    const version = getTokenKeyVersion()
    const token = jwt.sign({ ...claims }, keyFor(version), {
        algorithm: 'HS256',
        keyid: `${KEY_ID_PREFIX}${version}`,
        issuer: getTokenIssuer(),
        audience,
        subject,
        ...(jti ? { jwtid: jti } : {}),
        ...(expiresIn !== undefined ? { expiresIn: expiresIn as SignOptions['expiresIn'] } : {}),
    })

    const { exp } = jwt.decode(token) as { exp?: number }

    return { token, expiresAt: exp ? new Date(exp * 1000) : undefined }
}

export function verifyToken (token: unknown, audience: string, options: { ignoreExpiration?: boolean } = {}): TokenClaims {
    if (typeof token !== 'string' || !token) throw new TokenError('invalid')

    try {
        const claims = jwt.verify(token, keyFor(versionOf((jwt.decode(token, { complete: true }) as { header?: { kid?: string } } | null)?.header?.kid)), { algorithms: ['HS256'], issuer: getTokenIssuer(), audience, ignoreExpiration: options.ignoreExpiration }) as Partial<TokenClaims>

        if (typeof claims.sub !== 'string' || !claims.sub) throw new TokenError('invalid')

        return { ...claims, expiresAt: claims.exp ? new Date(claims.exp * 1000) : undefined } as TokenClaims
    } catch (error: any) {
        if (error instanceof TokenError) throw error
        if (error?.name === 'TokenExpiredError') throw new TokenError('expired')
        if (error?.name === 'JsonWebTokenError' || error?.name === 'NotBeforeError') throw new TokenError('invalid')

        throw error
    }
}

export interface SessionClaims {
    userId: string
    sessionId?: string
    exp?: number
}

export function verifySessionToken (token: unknown): SessionClaims {
    const claims = verifyToken(token, SESSION_AUDIENCE)

    return {
        userId: claims.sub,
        sessionId: typeof claims.sid === 'string' ? claims.sid : undefined,
        exp: claims.exp,
    }
}

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')
