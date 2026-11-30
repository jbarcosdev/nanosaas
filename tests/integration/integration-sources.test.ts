import { ObjectId } from 'mongodb'
import { Actor } from '@common/base/actor'
import { OrgRole, Scope } from '@common/db'
import { eventBus } from '@common/events'
import { Permission, defineRole, roles } from '@common/base'
import { createIntegration, deleteIntegration, getIntegration, integrationServices, IntegrationOwnership, listIntegrations, updateIntegration } from '@modules/integrations'
import { GetAccessTokenUseCase } from '@modules/integrations/use-cases/get-access-token.use-case'
import { OAuthProviderRegistry } from '@modules/oauth/providers'
import { actorFor } from '../support/actors'
import { fakeMongo } from '../support/fake-mongo-client'

jest.mock('@common/db', () => jest.requireActual('@common/db'))
jest.mock('@common/db/mongo-db.client', () => ({
    MongoClient: class {},
    getMongoDBClient: () => require('../support/fake-mongo-client').fakeMongo,
}))

const organizationId = new ObjectId().toHexString()

const userIn = (role: OrgRole = OrgRole.MEMBER, productRoles: string[] = []): Actor => actorFor({ _id: new ObjectId(), email: 'a@mail.com', firstName: 'Ana' }, organizationId, role, productRoles)

const connection = (service: string, extra = {}) => ({ service, externalAccountId: `acc-${new ObjectId()}`, handle: `${service}@mail.com`, credentials: { type: 'oauth2', status: 'valid', refreshToken: 'refresh-1' }, ...extra }) as any

const sourceOf = (definitions: any[]) => ({
    find: async (service: string) => definitions.find(definition => definition.service === service),
    list: async () => definitions,
})

describe('integration services from a source', () => {
    beforeEach(() => {
        fakeMongo.reset()
        eventBus.clear()
        roles.clear()
        integrationServices.setSource(sourceOf([
            { service: 'zainar', kind: 'mcp', provider: 'zainar', ownership: IntegrationOwnership.USER },
            { service: 'crm', kind: 'mcp', provider: 'crm' },
            { service: 'gmail', kind: 'chat', provider: 'other', ownership: IntegrationOwnership.USER },
        ]))
    })

    afterEach(() => {
        integrationServices.setSource(undefined)
        roles.clear()
    })

    it('accepts a service that only the source knows and refuses the rest', async () => {
        await expect(createIntegration({ actor: userIn(OrgRole.OWNER), payload: connection('crm') })).resolves.toBeDefined()
        await expect(createIntegration({ actor: userIn(OrgRole.OWNER), payload: connection('nope') })).rejects.toMatchObject({ statusCode: 400 })
    })

    it('keeps the services of the code above the ones of the source', async () => {
        expect((await integrationServices.resolve('gmail'))?.provider).toBe('google')
        expect((await integrationServices.list()).filter(definition => definition.service === 'gmail')).toHaveLength(1)
    })

    it('lets any member connect and manage an integration of a service that belongs to the user', async () => {
        const ana = userIn()
        const { id } = await createIntegration({ actor: ana, payload: connection('zainar') })

        expect((await getIntegration({ actor: ana, id })).service).toBe('zainar')
        await expect(updateIntegration({ actor: ana, id, payload: { handle: 'ana@zainar.com' } })).resolves.toBeDefined()
        expect((await listIntegrations({ actor: ana })).items.map(item => item.service)).toEqual(['zainar'])
        expect((await listIntegrations({ actor: ana, service: 'zainar' })).items).toHaveLength(1)

        await deleteIntegration({ actor: ana, id })

        expect((await listIntegrations({ actor: ana })).items).toHaveLength(0)
    })

    it('keeps the integration of a person from everybody else, owners and admins included', async () => {
        defineRole({ key: 'integrations_viewer', permissions: [Permission.INTEGRATIONS_READ] })
        const ana = userIn()
        const { id } = await createIntegration({ actor: ana, payload: connection('zainar') })
        await createIntegration({ actor: userIn(OrgRole.OWNER), payload: connection('crm') })

        for (const other of [userIn(), userIn(OrgRole.ADMIN), userIn(OrgRole.OWNER), userIn(OrgRole.MEMBER, ['integrations_viewer'])]) {
            await expect(getIntegration({ actor: other, id })).rejects.toMatchObject({ statusCode: 404 })
            await expect(updateIntegration({ actor: other, id, payload: { handle: 'x' } })).rejects.toMatchObject({ statusCode: 404 })
            await expect(deleteIntegration({ actor: other, id })).rejects.toMatchObject({ statusCode: 404 })
            expect((await listIntegrations({ actor: other })).items.some(item => item.service === 'zainar')).toBe(false)
        }

        expect((await listIntegrations({ actor: userIn(OrgRole.OWNER) })).items.map(item => item.service)).toEqual(['crm'])
        await expect(listIntegrations({ actor: userIn(OrgRole.OWNER), service: 'zainar' })).resolves.toMatchObject({ items: [] })
    })

    it('still asks for a permission to see the integrations of the organization', async () => {
        const member = userIn()

        await expect(listIntegrations({ actor: member, service: 'crm' })).rejects.toMatchObject({ statusCode: 403 })
        await expect(createIntegration({ actor: member, payload: connection('crm') })).rejects.toMatchObject({ statusCode: 403 })
        expect((await listIntegrations({ actor: member })).items).toEqual([])
    })

    describe('access token', () => {
        const registry = (refresh: jest.Mock) => ({ find: async () => ({ refreshAccessToken: refresh }) }) as unknown as OAuthProviderRegistry

        it('finds the integration of the actor by service and refreshes it with the provider of the source', async () => {
            const refresh = jest.fn(async () => ({ accessToken: 'access-1', expiresAt: new Date(), scopes: [] }))
            const ana = userIn()
            await createIntegration({ actor: ana, payload: connection('zainar') })

            expect((await new GetAccessTokenUseCase(undefined, registry(refresh)).execute({ actor: ana, service: 'zainar' })).accessToken).toBe('access-1')
            expect(refresh).toHaveBeenCalledWith('refresh-1')
        })

        it('answers 404 to a person that has not connected the service, and 400 to a service that is not personal', async () => {
            const refresh = jest.fn()
            await createIntegration({ actor: userIn(), payload: connection('zainar') })

            await expect(new GetAccessTokenUseCase(undefined, registry(refresh)).execute({ actor: userIn(), service: 'zainar' })).rejects.toMatchObject({ statusCode: 404 })
            await expect(new GetAccessTokenUseCase(undefined, registry(refresh)).execute({ actor: userIn(OrgRole.OWNER), service: 'crm' })).rejects.toMatchObject({ statusCode: 400 })
            expect(refresh).not.toHaveBeenCalled()
        })

        it('returns the api key of a shared integration without calling any provider', async () => {
            const refresh = jest.fn()
            const owner = userIn(OrgRole.OWNER)
            const { id } = await createIntegration({ actor: owner, payload: { service: 'crm', handle: 'Service account', credentials: { type: 'api_key', status: 'valid', apiKey: 'key-123' } } as any })

            expect(await new GetAccessTokenUseCase(undefined, registry(refresh)).execute({ actor: owner, id })).toEqual({ accessToken: 'key-123' })
            await expect(new GetAccessTokenUseCase(undefined, registry(refresh)).execute({ actor: userIn(), id })).rejects.toMatchObject({ statusCode: 403 })
            expect(refresh).not.toHaveBeenCalled()
        })

        it('works with a trusted scope for the actor that asks', async () => {
            const refresh = jest.fn(async () => ({ accessToken: 'access-2', scopes: [] }))
            const ana = userIn()
            await createIntegration({ actor: ana, payload: connection('zainar') })

            const result = await new GetAccessTokenUseCase(undefined, registry(refresh)).execute({ actor: ana, service: 'zainar', scope: Scope.system('test: a trusted flow') })

            expect(result.accessToken).toBe('access-2')
        })
    })
})
