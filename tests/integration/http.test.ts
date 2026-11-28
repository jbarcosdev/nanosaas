import { ObjectId } from 'mongodb'
import { Permission, defineRole, roles } from '@common/base'
import { ErrorMessage, HttpError, HttpStatus } from '@common/error'
import { OrgRole } from '@common/db'
import { BaseController, createApiHandler, json, Route } from '@common/http'
import { setErrorReporter } from '@common/error/error-reporter'
import { createOrganization, assignMemberRoles, createInvitation, acceptInvitation } from '@modules/organizations'
import { CurrentUser } from '@common/base/current-user'
import { signToken } from '@modules/authentication/helpers/tokens'
import { fakeMongo } from '../support/fake-mongo-client'

jest.mock('@common/db', () => jest.requireActual('@common/db'))
jest.mock('@common/db/mongo-db.client', () => ({
    MongoClient: class {},
    getMongoDBClient: () => require('../support/fake-mongo-client').fakeMongo,
}))

class TestController extends BaseController {
    protected routes: Record<string, Route> = {
        'GET /open': { public: true, handler: async ({ requestContext }) => json(HttpStatus.OK, { version: requestContext.client.app?.version }) },
        'GET /me': { loadUser: true, handler: async ({ actor }) => json(HttpStatus.OK, { id: actor!.userId }) },
        'GET /billing': { can: [Permission.BILLING_READ], handler: async ({ organization }) => json(HttpStatus.OK, { organization: organization!.id, permissions: organization!.permissions }) },
        'GET /org/{orgId}/settings': { org: [OrgRole.OWNER, OrgRole.ADMIN], handler: async () => json(HttpStatus.OK, { ok: true }) },
        'GET /limited': { public: true, handler: async () => { throw new HttpError({ statusCode: HttpStatus.TOO_MANY_REQUESTS, errorMessage: ErrorMessage.TOO_MANY_ATTEMPTS, errorDetails: { retryAfterSeconds: 30 } }) } },
        'GET /boom': { public: true, handler: async () => { throw new Error('db down') } },
    }
}

const handler = createApiHandler([{ routes: ['GET /open', 'GET /me', 'GET /billing', 'GET /org/{orgId}/settings', 'GET /limited', 'GET /boom'], load: async () => new TestController() }])

const call = (routeKey: string, options: { token?: string, headers?: Record<string, string>, pathParameters?: Record<string, string> } = {}) => handler({
    routeKey,
    headers: { ...(options.token ? { authorization: `Bearer ${options.token}` } : {}), ...options.headers },
    pathParameters: options.pathParameters,
    requestContext: { requestId: 'r-1', http: { method: 'GET', sourceIp: '9.9.9.9' } },
})

const tokenOf = (user: CurrentUser) => signToken({ audience: 'session', subject: user.userId!, expiresIn: 60 }).token

const makeUser = async (email: string): Promise<CurrentUser> => {
    const { insertedId } = await fakeMongo.collection('users').insertOne({ email, role: 'user' })

    return CurrentUser.fromJSON({ _id: insertedId, email })
}

describe('http', () => {
    let owner: CurrentUser
    let accountant: CurrentUser
    let developer: CurrentUser
    let orgId: string

    beforeEach(async () => {
        fakeMongo.reset()
        roles.clear()
        defineRole({ key: 'accountant', permissions: [Permission.BILLING_READ] })
        defineRole({ key: 'developer', permissions: [Permission.INTEGRATIONS_READ] })
        owner = await makeUser('owner@mail.com')
        accountant = await makeUser('accountant@mail.com')
        developer = await makeUser('developer@mail.com')
        orgId = (await createOrganization({ actor: owner, payload: { name: 'Mesa' } }))._id

        for (const [user, role] of [[accountant, 'accountant'], [developer, 'developer']] as const) {
            const { token } = await createInvitation({ actor: owner, organizationId: orgId, payload: { email: user.email } })
            await acceptInvitation({ actor: user, payload: { token } })
            await assignMemberRoles({ actor: owner, organizationId: orgId, userId: user.userId, payload: { roles: [role] } })
        }
    })

    afterAll(() => roles.clear())

    it('answers a public route with the client context read from the header', async () => {
        const response = await call('GET /open', { headers: { 'X-Client-Context': JSON.stringify({ app: { version: '2.0.3' } }) } })

        expect(response.statusCode).toBe(200)
        expect(JSON.parse(response.body!)).toEqual({ version: '2.0.3' })
    })

    it('answers 404 for a route nobody serves and 401 without a token or with a bad one', async () => {
        expect((await call('GET /nope')).statusCode).toBe(404)
        expect((await call('GET /me')).statusCode).toBe(401)
        expect((await call('GET /me', { token: 'nope' })).statusCode).toBe(401)
        expect(JSON.parse((await call('GET /me')).body!)).toEqual({ message: ErrorMessage.INVALID_TOKEN })
    })

    it('loads the user of the token', async () => {
        const response = await call('GET /me', { token: tokenOf(owner) })

        expect(JSON.parse(response.body!)).toEqual({ id: owner.userId })
    })

    it('lets in who has the permission of the route, with the permissions of the active organization', async () => {
        const response = await call('GET /billing', { token: tokenOf(accountant), headers: { 'x-organization-id': orgId } })

        expect(response.statusCode).toBe(200)
        expect(JSON.parse(response.body!).permissions).toContain(Permission.BILLING_READ)
    })

    it('refuses who does not have the permission, with 403 and what was needed, and the owner always passes', async () => {
        const refused = await call('GET /billing', { token: tokenOf(developer), headers: { 'x-organization-id': orgId } })

        expect(refused.statusCode).toBe(403)
        expect(JSON.parse(refused.body!)).toEqual({ message: ErrorMessage.FORBIDDEN, details: { required: [Permission.BILLING_READ] } })
        expect((await call('GET /billing', { token: tokenOf(owner), headers: { 'x-organization-id': orgId } })).statusCode).toBe(200)
    })

    it('takes the organization from the path or the header, and the first one of the user without them', async () => {
        expect((await call('GET /billing', { token: tokenOf(accountant) })).statusCode).toBe(200)
        expect((await call('GET /billing', { token: tokenOf(accountant), headers: { 'x-organization-id': new ObjectId().toHexString() } })).statusCode).toBe(404)
        expect((await call('GET /org/{orgId}/settings', { token: tokenOf(owner), pathParameters: { orgId } })).statusCode).toBe(200)
        expect((await call('GET /org/{orgId}/settings', { token: tokenOf(accountant), pathParameters: { orgId } })).statusCode).toBe(403)
    })

    it('answers a 429 with its Retry-After and hides the detail of an unexpected error, reporting it', async () => {
        const reporter = jest.fn()
        setErrorReporter(reporter)

        const limited = await call('GET /limited')
        const boom = await call('GET /boom')

        expect(limited.statusCode).toBe(429)
        expect(limited.headers?.['retry-after']).toBe('30')
        expect(boom.statusCode).toBe(500)
        expect(JSON.parse(boom.body!)).toEqual({ message: ErrorMessage.INTERNAL_ERROR })
        expect(reporter).toHaveBeenCalledWith(expect.objectContaining({ message: 'db down' }), expect.objectContaining({ source: 'http' }))
        setErrorReporter(undefined)
    })

    it('answers 400 for a body that is not json', async () => {
        const response = await handler({ routeKey: 'GET /open', body: '{no', requestContext: { http: { sourceIp: '1.1.1.1' } } })

        expect(response.statusCode).toBe(400)
    })
})
