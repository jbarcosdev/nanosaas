import { getAppName } from '../config'
import { logger } from '../logger'
import { getErrorReporter } from './error-reporter'
import { HttpError } from './http-error'

export const reportError = async (error: Error | HttpError | string, details?: object): Promise<void> => {
    error = typeof error === 'string' ? new Error(error) : error

    logger.debug({ error: details, message: error instanceof HttpError ? error.errorMessage : error?.message }, '[Report Error] Reporting new error')

    const reporter = getErrorReporter()
    if (!reporter) return

    try {
        await reporter(error, { source: getAppName(), ...details })
    } catch (failure) {
        logger.error({ error: failure }, '[Report Error] The error reporter failed')
    }
}
