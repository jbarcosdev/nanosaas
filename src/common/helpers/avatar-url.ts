import { ErrorMessage, HttpError, HttpStatus } from '@common/error'

const AVATAR_URL_MAX_LENGTH = 2048
const HTTPS_PROTOCOL = 'https:'

const parse = (value: string): URL | null => {
    try {
        return new URL(value)
    } catch {
        return null
    }
}

export const cleanAvatarUrl = (value: unknown): string => {
    const text = typeof value === 'string' ? value.trim() : ''
    const url = text.length <= AVATAR_URL_MAX_LENGTH ? parse(text) : null

    if (!url || url.protocol !== HTTPS_PROTOCOL) throw new HttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.INVALID_AVATAR_URL })

    return url.href
}
