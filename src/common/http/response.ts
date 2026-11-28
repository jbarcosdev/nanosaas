import { ContentType, HttpHeader, HttpStatus } from './http-status'
import { HttpResponse } from './types'

export const json = (statusCode: number, body?: unknown, headers: Record<string, string> = {}): HttpResponse => ({
    statusCode,
    headers: { [HttpHeader.CONTENT_TYPE]: ContentType.JSON, ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
})

export const noContent = (): HttpResponse => json(HttpStatus.NO_CONTENT)

export const redirect = (location: string): HttpResponse => ({ statusCode: HttpStatus.FOUND, headers: { [HttpHeader.LOCATION]: location } })
