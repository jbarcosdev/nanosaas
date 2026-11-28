import { Logger } from '@common/logger'
import { reportError } from '@common/error'
import { HttpError, HttpErrorProps } from '@common/error'
import { secretManager } from '@common/utils/secret-manager'
import { ErrorMessage, HttpStatus } from '@common/error'

export abstract class BaseApp {
    public logger: Logger = new Logger()
    public secretManager = secretManager

    public reportError = reportError

    public async onCatch (error: Error) {
        await reportError(error)
        throw error
    }

    public throwHttpError (error: HttpErrorProps): never {
        throw new HttpError(error)
    }

    public throwError401 (details?: unknown): never {
        this.throwHttpError({
            statusCode: HttpStatus.UNAUTHORIZED,
            errorMessage: ErrorMessage.NOT_AUTHENTICATED,
            errorDetails: JSON.stringify(details ?? {}),
        })
    }

    public throwError403 (details?: unknown): never {
        this.throwHttpError({
            statusCode: HttpStatus.FORBIDDEN,
            errorMessage: ErrorMessage.FORBIDDEN,
            errorDetails: JSON.stringify(details ?? {}),
        })
    }
}
