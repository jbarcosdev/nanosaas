import { createHash } from 'node:crypto'

const PLACEHOLDER_TOP_LEVEL = '.invalid'
const LOCAL_PREFIX = 'ext-'
const HASH_LENGTH = 32

export const isPlaceholderEmail = (email: unknown): boolean => typeof email === 'string' && email.trim().toLowerCase().endsWith(PLACEHOLDER_TOP_LEVEL)

export const placeholderEmailOf = (externalId: string, domain: string): string => `${LOCAL_PREFIX}${createHash('sha256').update(externalId).digest('hex').slice(0, HASH_LENGTH)}@${domain}`
