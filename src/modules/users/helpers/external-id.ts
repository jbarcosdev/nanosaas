import { ErrorMessage, HttpError, HttpStatus } from '@common/error'

const EXTERNAL_ID_MAX_LENGTH = 255
const FORBIDDEN_CHARACTERS = /[<>\u0000-\u001f\u007f]/

export const cleanExternalId = (value: unknown): string => {
    const text = typeof value === 'string' ? value.trim() : ''

    if (!text || text.length > EXTERNAL_ID_MAX_LENGTH || FORBIDDEN_CHARACTERS.test(text)) throw new HttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.INVALID_EXTERNAL_ID })

    return text
}
