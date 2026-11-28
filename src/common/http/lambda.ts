import { HttpError } from '@common/error/http-error'
import { HttpHeader, HttpStatus, UNKNOWN_IP } from './http-status'
import { Controller } from './base.controller'
import { json } from './response'
import { HttpRequest, HttpResponse } from './types'
import { ErrorMessage } from '@common/error'

export interface ApiGatewayV2Event {
    routeKey: string
    rawPath?: string
    headers?: Record<string, string | undefined>
    queryStringParameters?: Record<string, string | undefined>
    pathParameters?: Record<string, string | undefined>
    body?: string
    isBase64Encoded?: boolean
    requestContext?: { requestId?: string, http?: { method?: string, sourceIp?: string, path?: string } }
}

export interface ApiGatewayV2Result {
    statusCode: number
    headers?: Record<string, string>
    body?: string
}

export interface ApiModule {
    routes: string[]
    load: () => Promise<Controller>
}

const readRawBody = (event: ApiGatewayV2Event): string => {
    if (!event.body) return ''

    return event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString() : event.body
}

const parseBody = (raw: string): Record<string, any> => {
    if (!raw) return {}

    try {
        const parsed = JSON.parse(raw)

        return parsed && typeof parsed === 'object' ? parsed : {}
    } catch {
        throw new HttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.INVALID_JSON })
    }
}

export const fromApiGatewayV2 = (event: ApiGatewayV2Event): HttpRequest => {
    const rawBody = readRawBody(event)

    return {
        routeKey: event.routeKey,
        method: event.requestContext?.http?.method ?? event.routeKey.split(' ')[0],
        path: event.rawPath ?? event.requestContext?.http?.path ?? '',
        headers: Object.fromEntries(Object.entries(event.headers ?? {}).map(([key, value]) => [key.toLowerCase(), value])),
        query: event.queryStringParameters ?? {},
        params: event.pathParameters ?? {},
        body: parseBody(rawBody),
        rawBody,
        ip: event.requestContext?.http?.sourceIp ?? UNKNOWN_IP,
        requestId: event.requestContext?.requestId,
    }
}

export const toApiGatewayV2 = (response: HttpResponse): ApiGatewayV2Result => response

export function createApiHandler (modules: ApiModule[], options: { trustedIpHeader?: HttpHeader | string } = {}) {
    const modulesByRoute = new Map<string, ApiModule>(modules.flatMap(module => module.routes.map(route => [route, module] as const)))
    const controllers = new Map<ApiModule, Promise<Controller>>()

    const controllerOf = (module: ApiModule) => {
        let controller = controllers.get(module)
        if (!controller) {
            controller = module.load()
            controllers.set(module, controller)
        }

        return controller
    }

    return async (event: ApiGatewayV2Event): Promise<ApiGatewayV2Result> => {
        const module = modulesByRoute.get(event.routeKey)
        if (!module) return json(HttpStatus.NOT_FOUND, { message: ErrorMessage.RESOURCE_NOT_FOUND })

        let request: HttpRequest
        try {
            request = fromApiGatewayV2(event)
        } catch (error) {
            if (error instanceof HttpError) return json(error.statusCode, { message: error.errorMessage })
            throw error
        }

        if (options.trustedIpHeader && request.headers[options.trustedIpHeader]) request.ip = request.headers[options.trustedIpHeader]!

        return toApiGatewayV2(await (await controllerOf(module)).handle(request))
    }
}
