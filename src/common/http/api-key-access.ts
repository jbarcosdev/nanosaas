import { HttpRequest } from './types'

export interface ApiKeyAccess {
    allows: (request: HttpRequest) => boolean
    purpose?: string
}

let current: ApiKeyAccess | undefined

export const setApiKeyAccess = (access: ApiKeyAccess | undefined): void => {
    current = access
}

export const getApiKeyAccess = (): ApiKeyAccess | undefined => current
