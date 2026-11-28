import { ObjectId } from 'mongodb'
import { CurrentUser } from '@common/base/current-user'
import { configure, resetConfig } from '@common/config'
import { OrgRole, Scope } from '@common/db'
import { eventBus } from '@common/events'
import { HttpRequestError } from '@common/helpers/http'
import { createIntegration, deleteIntegration, getIntegration, listIntegrations, updateIntegration, integrationServices, IntegrationEventType, TokenCheck, registerIntegrationExtension } from '@modules/integrations'
import { integrationExtensions } from '@modules/integrations/helpers/integration-extensions'
import { IntegrationRepository } from '@modules/integrations/repositories'
import { IntegrationPurposeHandler } from '@modules/integrations/purposes/integration.purpose'
import { CheckIntegrationCredentialsUseCase } from '@modules/integrations/use-cases/check-integration-credentials.use-case'
import { GetAccessTokenUseCase } from '@modules/integrations/use-cases/get-access-token.use-case'
import { OAuthProviderRegistry } from '@modules/oauth/providers'
import { CipherPurpose, dataContext, decrypt } from '@common/crypto'
import { Permission, defineRole, roles } from '@common/base'
import { fakeMongo } from '../support/fake-mongo-client'

jest.mock('@common/db', () => jest.requireActual('@common/db'))
jest.mock('@common/db/mongo-db.client', () => ({
    MongoClient: class {},
    getMongoDBClient: () => require('../support/fake-mongo-client').fakeMongo,
}))

const organizationId = new ObjectId().toHexString()
const otherOrganizationId = new ObjectId().toHexString()

const userIn = (orgId: string, role: OrgRole = OrgRole.OWNER, roles: string[] = []): CurrentUser => CurrentUser.fromJSON({ _id: new ObjectId(), email: 'a@mail.com', firstName: 'Ana' }).setActiveOrganization(orgId, role, roles)

const storedToken = (): string => {
    const [doc] = fakeMongo.collection('integrations').docs

    return decrypt(doc.credentials.refreshToken, { purpose: CipherPurpose.DATA, context: dataContext('integrations', doc._id, 'credentials.refreshToken') })
}

const payload = (extra = {}) => ({ service: 'gmail', externalAccountId: 'g-1', handle: 'ana@gmail.com', credentials: { type: 'oauth2', status: 'valid', refreshToken: 'enc' }, ...extra }) as any

describe('integrations', () => {
    beforeEach(() => {
        fakeMongo.reset()
        eventBus.clear()
        integrationExtensions.clear()
    })

    afterEach(() => resetConfig())

    it('creates the integration for the organization and publishes it', async () => {
        const created = jest.fn(async () => undefined)
        eventBus.subscribe(IntegrationEventType.CREATED, created)
        const user = userIn(organizationId)

        const { id, requiredErrors } = await createIntegration({ actor: user, payload: payload() })

        expect(requiredErrors).toEqual([])
        expect(String(fakeMongo.collection('integrations').docs[0].organizationId)).toBe(organizationId)
        expect(created).toHaveBeenCalledWith(expect.objectContaining({ payload: expect.objectContaining({ integrationId: id, organizationId, service: 'gmail' }) }))
    })

    it('refuses a service that nobody registered and accepts one the app registers', async () => {
        await expect(createIntegration({ actor: userIn(organizationId), payload: payload({ service: 'slack' }) })).rejects.toMatchObject({ statusCode: 400 })

        integrationServices.register({ service: 'slack', kind: 'chat', provider: 'slack' })
        await expect(createIntegration({ actor: userIn(organizationId), payload: payload({ service: 'slack', externalAccountId: 's-1' }) })).resolves.toBeDefined()
    })

    it('shares the integrations inside the organization and hides them from the others', async () => {
        const { id } = await createIntegration({ actor: userIn(organizationId), payload: payload() })

        expect((await getIntegration({ actor: userIn(organizationId), id })).handle).toBe('ana@gmail.com')
        expect((await listIntegrations({ actor: userIn(organizationId) })).items).toHaveLength(1)
        await expect(getIntegration({ actor: userIn(otherOrganizationId), id })).rejects.toMatchObject({ statusCode: 404 })
        expect((await listIntegrations({ actor: userIn(otherOrganizationId) })).items).toHaveLength(0)
    })

    it('lists by kind and by service, and never returns the credentials', async () => {
        await createIntegration({ actor: userIn(organizationId), payload: payload() })
        await createIntegration({ actor: userIn(organizationId), payload: payload({ service: 'gcalendar', externalAccountId: 'g-2', handle: 'cal' }) })

        const emails = await listIntegrations({ actor: userIn(organizationId), kind: 'email' })

        expect(emails.items.map(item => item.service)).toEqual(['gmail'])
        expect(JSON.stringify(emails)).not.toContain('refreshToken')
        await expect(listIntegrations({ actor: userIn(organizationId), service: 'nope' })).rejects.toMatchObject({ statusCode: 400 })
    })

    it('updates the credentials and tells the subscribers that they changed', async () => {
        const updated = jest.fn(async () => undefined)
        eventBus.subscribe(IntegrationEventType.UPDATED, updated)
        const { id } = await createIntegration({ actor: userIn(organizationId), payload: payload() })

        await updateIntegration({ actor: userIn(organizationId), id, payload: { credentials: { status: 'revoked' } } as any })

        expect(updated).toHaveBeenCalledWith(expect.objectContaining({ payload: expect.objectContaining({ credentialsChanged: true }) }))
        await expect(updateIntegration({ actor: userIn(otherOrganizationId), id, payload: { handle: 'x' } })).rejects.toMatchObject({ statusCode: 404 })
    })

    it('disconnects with a soft delete that frees the account and keeps the handle for the webhooks', async () => {
        const deleted = jest.fn(async () => undefined)
        eventBus.subscribe(IntegrationEventType.DELETED, deleted)
        const { id } = await createIntegration({ actor: userIn(organizationId), payload: payload() })

        await deleteIntegration({ actor: userIn(organizationId, OrgRole.ADMIN), id })

        const [doc] = fakeMongo.collection('integrations').docs
        expect(doc).toMatchObject({ deletedHandle: 'ana@gmail.com', deletedExternalAccountId: 'g-1', deletedReason: 'user_disconnected' })
        expect(doc.handle).toBeUndefined()
        expect(doc.deletedAt).toBeInstanceOf(Date)
        expect(deleted).toHaveBeenCalledTimes(1)
        expect((await listIntegrations({ actor: userIn(organizationId) })).items).toHaveLength(0)
        const found = await new IntegrationRepository().findDeletedByHandle('ana@gmail.com', Scope.system('test'))
        expect(found?.credentials?.refreshToken).toBe('enc')
    })

    it('hides the integrations from a plain member and lets a role of the product see them without changing them', async () => {
        roles.clear()
        defineRole({ key: 'integrations_viewer', permissions: [Permission.INTEGRATIONS_READ] })
        const { id } = await createIntegration({ actor: userIn(organizationId), payload: payload() })
        const member = () => userIn(organizationId, OrgRole.MEMBER)
        const viewer = () => userIn(organizationId, OrgRole.MEMBER, ['integrations_viewer'])

        await expect(listIntegrations({ actor: member() })).rejects.toMatchObject({ statusCode: 403 })
        await expect(getIntegration({ actor: member(), id })).rejects.toMatchObject({ statusCode: 403 })
        expect((await listIntegrations({ actor: viewer() })).items).toHaveLength(1)
        await expect(deleteIntegration({ actor: viewer(), id })).rejects.toMatchObject({ statusCode: 403 })
        await expect(updateIntegration({ actor: viewer(), id, payload: { handle: 'x' } })).rejects.toMatchObject({ statusCode: 403 })
        roles.clear()
    })

    it('keeps the data of an extension, and the client cannot write the protected ones', async () => {
        registerIntegrationExtension({ key: 'sync', clientWritable: true, protectedPaths: ['cursor'], fromJSON: (value: any) => value, toJSON: (value: any) => value })

        await createIntegration({ actor: userIn(organizationId), payload: payload({ sync: { enabled: true, cursor: 'abc' }, properties: { a: 1 } }) })

        const [doc] = fakeMongo.collection('integrations').docs
        expect(doc.sync).toEqual({ enabled: true })
        expect(doc.properties).toBeUndefined()
    })

    describe('access token', () => {
        const registryWith = (refreshAccessToken: jest.Mock) => ({ resolve: () => ({ refreshAccessToken }) }) as unknown as OAuthProviderRegistry

        const connect = async () => {
            const user = userIn(organizationId)
            const { id } = await createIntegration({ actor: user, payload: payload({ credentials: { type: 'oauth2', status: 'valid', refreshToken: 'refresh-1' } }) })

            return { id, user }
        }

        it('exchanges the stored refresh token and returns the access token without exposing the refresh token', async () => {
            const refresh = jest.fn(async () => ({ accessToken: 'access-1', expiresAt: new Date(), scopes: [] }))
            const { id, user } = await connect()

            const result = await new GetAccessTokenUseCase(undefined, registryWith(refresh)).execute({ actor: user, id })

            expect(result.accessToken).toBe('access-1')
            expect(refresh).toHaveBeenCalledWith('refresh-1')
            expect(storedToken()).toBe('refresh-1')
        })

        it('marks the credentials as revoked when the provider says the grant is gone', async () => {
            const refresh = jest.fn(async () => { throw new HttpRequestError(400, { error: 'invalid_grant' }) })
            const { id, user } = await connect()

            await expect(new GetAccessTokenUseCase(undefined, registryWith(refresh)).execute({ actor: user, id })).rejects.toMatchObject({ statusCode: 409 })
            expect(fakeMongo.collection('integrations').docs[0].credentials.status).toBe('revoked')
            expect(await new CheckIntegrationCredentialsUseCase(new GetAccessTokenUseCase(undefined, registryWith(refresh))).execute({ actor: user, id })).toBe(TokenCheck.REVOKED)
        })

        it('reports a failed check, and not a revoked one, when the provider is down', async () => {
            const refresh = jest.fn(async () => { throw new Error('timeout') })
            const { id, user } = await connect()

            expect(await new CheckIntegrationCredentialsUseCase(new GetAccessTokenUseCase(undefined, registryWith(refresh))).execute({ actor: user, id })).toBe(TokenCheck.FAILED)
            expect(fakeMongo.collection('integrations').docs[0].credentials.status).toBe('valid')
        })
    })

    describe('oauth purpose', () => {
        const handler = (onCompleted = jest.fn(async () => undefined)) => new IntegrationPurposeHandler({ appUrl: 'https://app.example.com/', returnPath: '/settings', onCompleted })
        const completed = (user: CurrentUser, extra = {}) => ({
            actor: user,
            state: { provider: 'google', purpose: 'integration', service: 'gmail', redirectUri: 'x', codeVerifier: 'v', expiresAt: 0 },
            result: { accountId: 'g-1', handle: 'ana@gmail.com', accessToken: 'a', refreshToken: 'r', scopes: ['gmail'], ...extra },
        }) as any

        it('creates the integration of the organization and redirects to the success page', async () => {
            const onCompleted = jest.fn(async () => undefined)

            const url = await handler(onCompleted).complete(completed(userIn(organizationId)))

            expect(url).toBe('https://app.example.com/en/settings/success?service=gmail')
            expect(onCompleted).toHaveBeenCalledTimes(1)
            expect(storedToken()).toBe('r')
        })

        it('updates the integration when the same organization links the account again', async () => {
            await handler().complete(completed(userIn(organizationId)))
            await handler().complete(completed(userIn(organizationId), { refreshToken: 'r2' }))

            expect(fakeMongo.collection('integrations').docs).toHaveLength(1)
            expect(storedToken()).toBe('r2')
        })

        it('refuses an account that another organization already linked, saying it is an email for the email services', async () => {
            await handler().complete(completed(userIn(organizationId)))

            const url = await handler().complete(completed(userIn(otherOrganizationId)))

            expect(url).toContain('/error?service=gmail&message=email_already_linked')
            expect(fakeMongo.collection('integrations').docs).toHaveLength(1)
        })

        it('answers an error page with the failure on a failed authorization', () => {
            const url = handler().failure({ failure: 'access_denied' as any, state: { service: 'gmail', returnPath: '/x' } as any, actor: userIn(organizationId) })

            expect(url).toBe('https://app.example.com/en/x/error?service=gmail&message=access_denied')
        })
    })
})
