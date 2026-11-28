import { getApiBaseUrl } from '@common/config'

export const OAUTH_CALLBACK_PATH = '/oauth/{provider}/callback'

export const callbackUri = (provider: string): string => `${getApiBaseUrl()}${OAUTH_CALLBACK_PATH.replace('{provider}', provider)}`
