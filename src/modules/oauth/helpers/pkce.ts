import { createHash, randomBytes } from 'node:crypto'

const VERIFIER_BYTES = 48

export const createCodeVerifier = (): string => randomBytes(VERIFIER_BYTES).toString('base64url')

export const createCodeChallenge = (verifier: string): string => createHash('sha256').update(verifier).digest('base64url')
