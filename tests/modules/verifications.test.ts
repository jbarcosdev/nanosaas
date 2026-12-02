import { ErrorMessage } from '@common/error'
import { confirmVerification, issueVerification, purgeVerifications, verificationPurposes, VerificationFormat, VerificationPurpose } from '@modules/verifications'
import { ConfirmVerificationUseCase } from '@modules/verifications/use-cases/confirm-verification.use-case'
import { IssueVerificationUseCase } from '@modules/verifications/use-cases/issue-verification.use-case'
import { fakeMongo } from '../support/fake-mongo-client'

jest.mock('@common/utils/secret-manager', () => ({ secretManager: { get: (): string => '' } }))
jest.mock('@common/db', () => jest.requireActual('@common/db'))
jest.mock('@common/db/mongo-db.client', () => ({
    MongoClient: class {},
    getMongoDBClient: () => require('../support/fake-mongo-client').fakeMongo,
}))

const verifications = () => fakeMongo.collection('verifications')
const PHONE = '+573001112233'

const catchError = async (promise: Promise<unknown>): Promise<any> => {
    try {
        await promise
    } catch (error) {
        return error
    }
}

const wrongCodeOf = (code: string): string => code === '000000' ? '111111' : '000000'

describe('verifications', () => {
    beforeEach(() => fakeMongo.reset())

    describe('a code', () => {
        it('is numeric, has the length of the purpose and is never stored', async () => {
            const issued = await issueVerification({ purpose: VerificationPurpose.PASSWORD_CHANGE, subject: 'ana@mail.com' })

            expect(issued.format).toBe(VerificationFormat.CODE)
            expect(issued.secret).toMatch(/^\d{6}$/)
            expect(JSON.stringify(verifications().docs)).not.toContain(issued.secret)
            expect(verifications().docs[0].secretHash).toHaveLength(64)
        })

        it('lets the person confirm it once and answers the subject and the metadata', async () => {
            const issued = await issueVerification({ purpose: VerificationPurpose.PASSWORD_CHANGE, subject: 'Ana@Mail.com', metadata: { phone: PHONE } })

            const confirmed = await confirmVerification({ purpose: VerificationPurpose.PASSWORD_CHANGE, subject: 'ana@mail.com', secret: issued.secret })

            expect(confirmed).toMatchObject({ subject: 'ana@mail.com', metadata: { phone: PHONE } })
            expect(verifications().docs[0].usedAt).toBeInstanceOf(Date)
            expect((await catchError(confirmVerification({ purpose: VerificationPurpose.PASSWORD_CHANGE, subject: 'ana@mail.com', secret: issued.secret }))).errorMessage).toBe(ErrorMessage.INVALID_TOKEN)
        })

        it('does not work for another purpose or another subject', async () => {
            const issued = await issueVerification({ purpose: VerificationPurpose.PASSWORD_CHANGE, subject: 'ana@mail.com' })

            expect((await catchError(confirmVerification({ purpose: VerificationPurpose.ACCOUNT_DELETE, subject: 'ana@mail.com', secret: issued.secret }))).errorMessage).toBe(ErrorMessage.INVALID_TOKEN)
            expect((await catchError(confirmVerification({ purpose: VerificationPurpose.PASSWORD_CHANGE, subject: 'luis@mail.com', secret: issued.secret }))).errorMessage).toBe(ErrorMessage.INVALID_TOKEN)
        })

        it('counts each wrong attempt, tells how many are left and dies at the maximum', async () => {
            const issued = await issueVerification({ purpose: VerificationPurpose.PASSWORD_CHANGE, subject: 'ana@mail.com', maxAttempts: 3 })
            const wrong = wrongCodeOf(issued.secret)
            const attempt = () => catchError(confirmVerification({ purpose: VerificationPurpose.PASSWORD_CHANGE, subject: 'ana@mail.com', secret: wrong }))

            expect((await attempt()).errorDetails).toEqual({ attemptsLeft: 2 })
            expect((await attempt()).errorDetails).toEqual({ attemptsLeft: 1 })
            expect((await attempt()).errorDetails).toEqual({ attemptsLeft: 0 })
            expect(verifications().docs[0].invalidatedAt).toBeInstanceOf(Date)
            expect((await catchError(confirmVerification({ purpose: VerificationPurpose.PASSWORD_CHANGE, subject: 'ana@mail.com', secret: issued.secret }))).errorMessage).toBe(ErrorMessage.INVALID_TOKEN)
        })

        it('is replaced by a new one for the same purpose and subject, and the old one stays recorded', async () => {
            const first = await issueVerification({ purpose: VerificationPurpose.PASSWORD_CHANGE, subject: 'ana@mail.com' })
            const second = await issueVerification({ purpose: VerificationPurpose.PASSWORD_CHANGE, subject: 'ana@mail.com' })

            expect(verifications().docs).toHaveLength(2)
            expect(verifications().docs[0].invalidatedAt).toBeInstanceOf(Date)
            expect(second.secret).toMatch(/^\d{6}$/)
            await expect(confirmVerification({ purpose: VerificationPurpose.PASSWORD_CHANGE, subject: 'ana@mail.com', secret: second.secret })).resolves.toBeDefined()
            expect(first.id).not.toBe(second.id)
        })

        it('expires without being deleted', async () => {
            let now = new Date('2026-12-01T10:00:00Z')
            const issue = new IssueVerificationUseCase(undefined, () => now)
            const confirm = new ConfirmVerificationUseCase(undefined, () => now)
            const issued = await issue.execute({ purpose: VerificationPurpose.PASSWORD_CHANGE, subject: 'ana@mail.com', ttlSeconds: 900 })

            now = new Date('2026-12-01T10:15:01Z')

            expect((await catchError(confirm.execute({ purpose: VerificationPurpose.PASSWORD_CHANGE, subject: 'ana@mail.com', secret: issued.secret }))).errorMessage).toBe(ErrorMessage.VERIFICATION_EXPIRED)
            expect(verifications().docs).toHaveLength(1)
            expect(verifications().docs[0].usedAt).toBeUndefined()
        })

        it('limits how many are issued for the same subject and tells when to try again', async () => {
            const issue = new IssueVerificationUseCase()
            const params = { purpose: VerificationPurpose.PASSWORD_CHANGE, subject: 'ana@mail.com', issueLimit: { max: 2, windowSeconds: 3600 } }

            await issue.execute(params)
            await issue.execute(params)
            const error = await catchError(issue.execute(params))

            expect(error.errorMessage).toBe(ErrorMessage.TOO_MANY_ATTEMPTS)
            expect(error.errorDetails.retryAfterSeconds).toBeGreaterThan(3590)
            expect(error.errorDetails.retryAfterSeconds).toBeLessThanOrEqual(3600)
            expect(verifications().docs).toHaveLength(2)
        })
    })

    describe('a link', () => {
        it('is a long random token that is confirmed with no subject and has no attempts', async () => {
            const issued = await issueVerification({ purpose: VerificationPurpose.PASSWORD_RESET, subject: 'ana@mail.com', format: VerificationFormat.LINK })

            expect(issued.secret.length).toBeGreaterThanOrEqual(40)
            expect(verifications().docs[0].maxAttempts).toBe(0)
            expect((await catchError(confirmVerification({ purpose: VerificationPurpose.PASSWORD_RESET, secret: 'not-a-token' }))).errorMessage).toBe(ErrorMessage.INVALID_TOKEN)
            expect((await catchError(confirmVerification({ purpose: VerificationPurpose.ACCOUNT_DELETE, secret: issued.secret }))).errorMessage).toBe(ErrorMessage.INVALID_TOKEN)

            const confirmed = await confirmVerification({ purpose: VerificationPurpose.PASSWORD_RESET, secret: issued.secret })

            expect(confirmed.subject).toBe('ana@mail.com')
            expect((await catchError(confirmVerification({ purpose: VerificationPurpose.PASSWORD_RESET, secret: issued.secret }))).errorMessage).toBe(ErrorMessage.INVALID_TOKEN)
        })
    })

    describe('purposes', () => {
        afterEach(() => verificationPurposes.register({ purpose: VerificationPurpose.PASSWORD_CHANGE }))

        it('refuses a purpose that nobody registered and accepts one that the app registers, with its own defaults', async () => {
            expect((await catchError(issueVerification({ purpose: 'phone_verify', subject: PHONE }))).errorMessage).toBe(ErrorMessage.INVALID_VERIFICATION_PURPOSE)

            verificationPurposes.register({ purpose: 'phone_verify', ttlSeconds: 300, codeLength: 4, maxAttempts: 3 })
            const issued = await issueVerification({ purpose: 'phone_verify', subject: PHONE })

            expect(issued.secret).toMatch(/^\d{4}$/)
            expect(issued.expiresAt.getTime() - verifications().docs[0].createdAt.getTime()).toBeLessThanOrEqual(300 * 1000 + 1000)
            expect(verifications().docs[0].maxAttempts).toBe(3)
            await expect(confirmVerification({ purpose: 'phone_verify', subject: PHONE, secret: issued.secret })).resolves.toMatchObject({ subject: PHONE })
        })

        it('lets the call override the defaults of the purpose', async () => {
            const issued = await issueVerification({ purpose: VerificationPurpose.PASSWORD_CHANGE, subject: 'ana@mail.com', codeLength: 8, ttlSeconds: 60 })

            expect(issued.secret).toMatch(/^\d{8}$/)
        })
    })

    describe('purging', () => {
        it('deletes only what is older than the date', async () => {
            await issueVerification({ purpose: VerificationPurpose.PASSWORD_CHANGE, subject: 'ana@mail.com' })
            verifications().docs[0].createdAt = new Date('2026-01-01T00:00:00Z')
            await issueVerification({ purpose: VerificationPurpose.PASSWORD_CHANGE, subject: 'luis@mail.com' })

            const deleted = await purgeVerifications({ olderThan: new Date('2026-06-01T00:00:00Z') })

            expect(deleted).toBe(1)
            expect(verifications().docs).toHaveLength(1)
            expect(verifications().docs[0].subject).toBe('luis@mail.com')
        })
    })
})
