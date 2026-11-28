export class HttpRequestError extends Error {
    constructor (public readonly status: number, public readonly data: unknown) {
        super(`Request failed with status code ${status}`)
    }
}

export enum RequestMethod {
    GET = 'GET',
    POST = 'POST',
    DELETE = 'DELETE',
}

interface HttpOptions {
    method?: RequestMethod
    headers?: Record<string, string>
    json?: unknown
    form?: Record<string, string>
    timeoutMs?: number
}

export const http = async <T = any>(url: string, { method = RequestMethod.GET, headers = {}, json, form, timeoutMs }: HttpOptions = {}): Promise<{ status: number, data: T }> => {
    const response = await fetch(url, {
        method,
        headers: { ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
        body: json !== undefined ? JSON.stringify(json) : form ? new URLSearchParams(form) : undefined,
        signal: timeoutMs ? AbortSignal.timeout(timeoutMs) : undefined,
    })

    const text = await response.text()
    let data: any = text

    try {
        data = text ? JSON.parse(text) : undefined
    } catch {}

    if (!response.ok) throw new HttpRequestError(response.status, data)

    return { status: response.status, data }
}
