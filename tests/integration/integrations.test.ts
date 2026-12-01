import { ObjectId } from 'mongodb'
import { actorFor } from '../support/actors'
import { Actor } from '@common/base/actor'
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
import { fakeMongo } from '../support/fake-mongo-client'

jest.mock('@common/db', () => jest.requireActual('@common/db'))
jest.mock('@common/db/mongo-db.client', () => ({
    MongoClient: class {},
    getMongoDBClient: () => require('../support/fake-mongo-client').fakeMongo,
}))

const organizationId = new ObjectId().toHexString()
const otherOrganizationId = new ObjectId().toHexString()

const userIn = (orgId: string, role: OrgRole = OrgRole.OWNER, roles: string[] = []): Actor => actorFor({ _id: new ObjectId(), email: 'a@mail.com', firstName: 'Ana' }, orgId, role, roles)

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

    it('creates the integration for the person, with no organization, and publishes it', async () => {
        const created = jest.fn(async () => undefined)
        eventBus.subscribe(IntegrationEventType.CREATED, created)
        const ana = userIn(organizationId)

        const { id, requiredErrors } = await createIntegration({ actor: ana, payload: payload() })

        const [doc] = fakeMongo.collection('integrations').docs
        expect(requiredErrors).toEqual([])
        expect(String(doc.ownerId)).toBe(ana.userId)
        expect(doc.organizationId).toBeUndefined()
        expect(created).toHaveBeenCalledWith(expect.objectContaining({ payload: expect.objectContaining({ integrationId: id, ownerId: ana.userId, service: 'gmail' }) }))
    })

    it('refuses a service that nobody registered and accepts one the app registers', async () => {
        await expect(createIntegration({ actor: userIn(organizationId), payload: payload({ service: 'slack' }) })).rejects.toMatchObject({ statusCode: 400 })

        integrationServices.register({ service: 'slack', kind: 'chat', provider: 'slack' })
        await expect(createIntegration({ actor: userIn(organizationId), payload: payload({ service: 'slack', externalAccountId: 's-1' }) })).resolves.toBeDefined()
    })

    it('keeps the integration of a person from everybody else, owners and admins included, and gives it to them in any organization', async () => {
        const ana = userIn(organizationId)
        const { id } = await createIntegration({ actor: ana, payload: payload() })
        const inOther = actorFor({ _id: new ObjectId(ana.userId), email: 'a@mail.com', firstName: 'Ana' }, otherOrganizationId, OrgRole.MEMBER)
        const alone = actorFor({ _id: new ObjectId(ana.userId), email: 'a@mail.com', firstName: 'Ana' })
        const neighbour = userIn(organizationId, OrgRole.ADMIN)

        expect((await getIntegration({ actor: ana, id })).handle).toBe('ana@gmail.com')
        expect((await getIntegration({ actor: inOther, id })).handle).toBe('ana@gmail.com')
        expect((await listIntegrations({ actor: alone })).items).toHaveLength(1)
        await expect(getIntegration({ actor: neighbour, id })).rejects.toMatchObject({ statusCode: 404 })
        expect((await listIntegrations({ actor: neighbour })).items).toHaveLength(0)
    })

    it('lists by kind and by service, and never returns the credentials', async () => {
        const ana = userIn(organizationId)
        await createIntegration({ actor: ana, payload: payload() })
        await createIntegration({ actor: ana, payload: payload({ service: 'gcalendar', externalAccountId: 'g-2', handle: 'cal' }) })

        const emails = await listIntegrations({ actor: ana, kind: 'email' })

        expect(emails.items.map(item => item.service)).toEqual(['gmail'])
        expect(JSON.stringify(emails)).not.toContain('refreshToken')
        await expect(listIntegrations({ actor: ana, service: 'nope' })).rejects.toMatchObject({ statusCode: 400 })
    })

    it('updates the credentials and tells the subscribers that they changed', async () => {
        const updated = jest.fn(async () => undefined)
        eventBus.subscribe(IntegrationEventType.UPDATED, updated)
        const ana = userIn(organizationId)
        const { id } = await createIntegration({ actor: ana, payload: payload() })

        await updateIntegration({ actor: ana, id, payload: { credentials: { status: 'revoked' } } as any })

        expect(updated).toHaveBeenCalledWith(expect.objectContaining({ payload: expect.objectContaining({ credentialsChanged: true }) }))
        await expect(updateIntegration({ actor: userIn(organizationId), id, payload: { handle: 'x' } })).rejects.toMatchObject({ statusCode: 404 })
    })

    it('disconnects with a soft delete that frees the account and keeps the handle for the webhooks', async () => {
        const deleted = jest.fn(async () => undefined)
        eventBus.subscribe(IntegrationEventType.DELETED, deleted)
        const ana = userIn(organizationId, OrgRole.MEMBER)
        const { id } = await createIntegration({ actor: ana, payload: payload() })

        await deleteIntegration({ actor: ana, id })

        const [doc] = fakeMongo.collection('integrations').docs
        expect(doc).toMatchObject({ deletedHandle: 'ana@gmail.com', deletedExternalAccountId: 'g-1', deletedReason: 'user_disconnected' })
        expect(doc.handle).toBeUndefined()
        expect(doc.deletedAt).toBeInstanceOf(Date)
        expect(deleted).toHaveBeenCalledTimes(1)
        expect((await listIntegrations({ actor: ana })).items).toHaveLength(0)
        const found = await new IntegrationRepository().findDeletedByHandle('ana@gmail.com', Scope.system('test'))
        expect(found?.credentials?.refreshToken).toBe('enc')
    })

    it('keeps the data of an extension, and the client cannot write the protected ones', async () => {
        registerIntegrationExtension({ key: 'sync', clientWritable: true, protectedPaths: ['cursor'], fromJSON: (value: any) => value, toJSON: (value: any) => value })

        await createIntegration({ actor: userIn(organizationId), payload: payload({ sync: { enabled: true, cursor: 'abc' }, properties: { a: 1 } }) })

        const [doc] = fakeMongo.collection('integrations').docs
        expect(doc.sync).toEqual({ enabled: true })
        expect(doc.properties).toBeUndefined()
    })

    describe('access token', () => {
        const registryWith = (refreshAccessToken: jest.Mock) => ({ find: async () => ({ refreshAccessToken }) }) as unknown as OAuthProviderRegistry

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

        it('keeps the new refresh token that the provider gives, so the next refresh uses it', async () => {
            const refresh = jest.fn()
                .mockResolvedValueOnce({ accessToken: 'access-1', refreshToken: 'refresh-2', scopes: [] })
                .mockResolvedValueOnce({ accessToken: 'access-2', refreshToken: 'refresh-3', scopes: [] })
            const { id, user } = await connect()
            const getAccessToken = new GetAccessTokenUseCase(undefined, registryWith(refresh))

            await getAccessToken.execute({ actor: user, id })
            expect(storedToken()).toBe('refresh-2')

            await getAccessToken.execute({ actor: user, id })
            expect(refresh).toHaveBeenNthCalledWith(2, 'refresh-2')
            expect(storedToken()).toBe('refresh-3')
        })

        it('does not write when the provider gives the same refresh token or none', async () => {
            const save = jest.spyOn(IntegrationRepository.prototype, 'saveRefreshToken')
            const refresh = jest.fn()
                .mockResolvedValueOnce({ accessToken: 'access-1', refreshToken: 'refresh-1', scopes: [] })
                .mockResolvedValueOnce({ accessToken: 'access-2', scopes: [] })
            const { id, user } = await connect()
            const getAccessToken = new GetAccessTokenUseCase(undefined, registryWith(refresh))

            await getAccessToken.execute({ actor: user, id })
            await getAccessToken.execute({ actor: user, id })

            expect(save).not.toHaveBeenCalled()
            expect(storedToken()).toBe('refresh-1')
            save.mockRestore()
        })

        it('still answers the access token when the new refresh token cannot be saved', async () => {
            const save = jest.spyOn(IntegrationRepository.prototype, 'saveRefreshToken').mockRejectedValue(new Error('database is down'))
            const refresh = jest.fn(async () => ({ accessToken: 'access-1', refreshToken: 'refresh-2', scopes: [] }))
            const { id, user } = await connect()

            const result = await new GetAccessTokenUseCase(undefined, registryWith(refresh)).execute({ actor: user, id })

            expect(result.accessToken).toBe('access-1')
            save.mockRestore()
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
        const completed = (user: Actor, extra = {}) => ({
            actor: user,
            state: { provider: 'google', purpose: 'integration', service: 'gmail', redirectUri: 'x', codeVerifier: 'v', expiresAt: 0 },
            result: { accountId: 'g-1', handle: 'ana@gmail.com', accessToken: 'a', refreshToken: 'r', scopes: ['gmail'], ...extra },
        }) as any

        it('creates the integration of the person and redirects to the success page', async () => {
            const onCompleted = jest.fn(async () => undefined)

            const url = await handler(onCompleted).complete(completed(userIn(organizationId)))

            expect(url).toBe('https://app.example.com/en/settings/success?service=gmail')
            expect(onCompleted).toHaveBeenCalledTimes(1)
            expect(storedToken()).toBe('r')
        })

        it('keeps a token that does not expire, encrypted, when the provider gives no refresh token, and answers it as it is', async () => {
            const refresh = jest.fn()
            const user = userIn(organizationId)

            expect(await handler().complete(completed(user, { refreshToken: undefined, accessToken: 'xoxp-long' }))).toContain('/success')

            const [doc] = fakeMongo.collection('integrations').docs
            expect(doc.credentials.refreshToken).toBeUndefined()
            expect(doc.credentials.accessToken).not.toContain('xoxp-long')
            expect(decrypt(doc.credentials.accessToken, { purpose: CipherPurpose.DATA, context: dataContext('integrations', doc._id, 'credentials.accessToken') })).toBe('xoxp-long')
            expect(await new GetAccessTokenUseCase(undefined, { find: async () => ({ refreshAccessToken: refresh }) } as unknown as OAuthProviderRegistry).execute({ actor: user, id: String(doc._id) })).toEqual({ accessToken: 'xoxp-long' })
            expect(refresh).not.toHaveBeenCalled()
            expect(JSON.stringify(await listIntegrations({ actor: user }))).not.toContain('xoxp-long')
        })

        it('updates the integration when the same person links the account again, from any organization', async () => {
            const ana = userIn(organizationId)
            await handler().complete(completed(ana))
            await handler().complete(completed(actorFor({ _id: new ObjectId(ana.userId), email: 'a@mail.com', firstName: 'Ana' }, otherOrganizationId, OrgRole.MEMBER), { refreshToken: 'r2' }))

            expect(fakeMongo.collection('integrations').docs).toHaveLength(1)
            expect(storedToken()).toBe('r2')
        })

        it('refuses an account that another person already linked, saying it is an email for the email services', async () => {
            await handler().complete(completed(userIn(organizationId)))

            const url = await handler().complete(completed(userIn(organizationId)))

            expect(url).toContain('/error?service=gmail&message=email_already_linked')
            expect(fakeMongo.collection('integrations').docs).toHaveLength(1)
        })

        it('answers an error page with the failure on a failed authorization', () => {
            const url = handler().failure({ failure: 'access_denied' as any, state: { service: 'gmail', returnPath: '/x' } as any, actor: userIn(organizationId) })

            expect(url).toBe('https://app.example.com/en/x/error?service=gmail&message=access_denied')
        })
    })
})
