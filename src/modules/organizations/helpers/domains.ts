import { ErrorMessage, HttpError, HttpStatus } from '@common/error'

const DOMAIN = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/

export const cleanDomains = (value: unknown): string[] | undefined => {
    if (value === undefined || value === null) return undefined
    if (!Array.isArray(value)) throw new HttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.INVALID_DOMAIN })

    const domains = [...new Set(value.map(item => typeof item === 'string' ? item.trim().toLowerCase().replace(/^@/, '') : ''))]
    const invalid = domains.find(domain => !DOMAIN.test(domain))
    if (invalid !== undefined) throw new HttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.INVALID_DOMAIN, errorDetails: { value: invalid } })

    return domains.length ? domains : undefined
}

export const domainOfEmail = (email: unknown): string | undefined => {
    if (typeof email !== 'string') return undefined

    const at = email.lastIndexOf('@')

    return at > 0 && at < email.length - 1 ? email.slice(at + 1).trim().toLowerCase() : undefined
}
