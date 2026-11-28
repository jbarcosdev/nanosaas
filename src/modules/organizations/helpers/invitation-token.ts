import { createHash, randomBytes } from 'node:crypto'

export const createInvitationToken = (): string => randomBytes(24).toString('base64url')

export const hashInvitationToken = (token: string): string => createHash('sha256').update(token).digest('hex')
