import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'
import { VerificationFormat } from '../entities'

const LINK_BYTES = 32
const SALT_BYTES = 16

export const generateSecret = (format: VerificationFormat, codeLength: number): string => format === VerificationFormat.CODE
    ? Array.from({ length: codeLength }, () => randomInt(10)).join('')
    : randomBytes(LINK_BYTES).toString('base64url')

export const generateSalt = (format: VerificationFormat): string | undefined => format === VerificationFormat.CODE ? randomBytes(SALT_BYTES).toString('hex') : undefined

export const hashSecret = (secret: string, salt?: string): string => createHash('sha256').update(salt ? `${salt}:${secret}` : secret).digest('hex')

export const sameHash = (a: string, b: string): boolean => {
    const left = Buffer.from(a)
    const right = Buffer.from(b)

    return left.length === right.length && timingSafeEqual(left, right)
}

export const normalizeSubject = (subject: string): string => subject.trim().toLowerCase()
