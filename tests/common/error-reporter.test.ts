import { reportError, HttpError } from '@common/error'
import { setErrorReporter } from '@common/index'

describe('setErrorReporter', () => {
    afterEach(() => setErrorReporter(undefined))

    it('hands the error and its details to the reporter, with a source', async () => {
        const reporter = jest.fn()
        setErrorReporter(reporter)
        const error = new Error('boom')

        await reportError(error, { source: 'mongo', collection: 'users' })

        expect(reporter).toHaveBeenCalledWith(error, { source: 'mongo', collection: 'users' })
    })

    it('uses the source nanosaas when the caller gives none, and turns a text into an Error', async () => {
        const reporter = jest.fn()
        setErrorReporter(reporter)

        await reportError('plain text')

        expect(reporter).toHaveBeenCalledWith(expect.objectContaining({ message: 'plain text' }), { source: 'nanosaas' })
    })

    it('does nothing without a reporter', async () => {
        await expect(reportError(new HttpError({ statusCode: 400, errorMessage: 'bad' }))).resolves.toBeUndefined()
    })

    it('never throws when the reporter fails', async () => {
        setErrorReporter(() => { throw new Error('reporter down') })

        await expect(reportError(new Error('boom'))).resolves.toBeUndefined()
    })
})
