import { randomBytes } from 'node:crypto'
import { getApiKeyPrefix } from '@common/config'

const SECRET_BYTES = 32
const HINT_LENGTH = 4

const head = (): string => `${getApiKeyPrefix()}_`

export const generateApiKey = (): { key: string, hint: string } => {
    const secret = randomBytes(SECRET_BYTES).toString('base64url')

    return { key: `${head()}${secret}`, hint: `${head()}...${secret.slice(-HINT_LENGTH)}` }
}

export const isApiKey = (value: unknown): boolean => typeof value === 'string' && value.startsWith(head())
