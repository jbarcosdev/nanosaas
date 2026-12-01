import { ObjectId } from 'mongodb'
import { Actor } from '@common/base/actor'
import { OrgRole } from '@common/db'
import { eventBus } from '@common/events'
import { createIntegration, integrationServices, IntegrationOwnership, listIntegrations, updateIntegration } from '@modules/integrations'
import { IntegrationPurposeHandler } from '@modules/integrations/purposes/integration.purpose'
import { GetAccessTokenUseCase } from '@modules/integrations/use-cases/get-access-token.use-case'
import { actorFor } from '../support/actors'
import { fakeMongo } from '../support/fake-mongo-client'

jest.mock('@common/db', () => jest.requireActual('@common/db'))
jest.mock('@common/db/mongo-db.client', () => ({
    MongoClient: class {},
    getMongoDBClient: () => require('../support/fake-mongo-client').fakeMongo,
}))

const organizationId = new ObjectId().toHexString()

const userIn = (): Actor => actorFor({ _id: new ObjectId(), email: 'a@mail.com', firstName: 'Ana' }, organizationId, OrgRole.MEMBER)

const connection = (apiKey: string, extra = {}) => ({ service: 'slack', externalAccountId: `acc-${apiKey}`, handle: `${apiKey}@mail.com`, credentials: { type: 'api_key', apiKey }, ...extra }) as any

describe('the app of an integration', () => {
    beforeEach(() => {
        fakeMongo.reset()
        eventBus.clear()
        integrationServices.setSource({ find: async service => service === 'slack' ? { service: 'slack', kind: 'chat', provider: 'slack', ownership: IntegrationOwnership.USER } : undefined, list: async () => [] })
    })

    afterEach(() => integrationServices.setSource(undefined))

    it('keeps two connections of the same service of a person apart by the app', async () => {
        const ana = userIn()
        await createIntegration({ actor: ana, payload: connection('key-conauto', { appId: 'conauto' }) })
        await createIntegration({ actor: ana, payload: connection('key-ecuaquimica', { appId: 'ecuaquimica' }) })
        await createIntegration({ actor: ana, payload: connection('key-plain') })
        const getAccessToken = new GetAccessTokenUseCase()

        expect((await getAccessToken.execute({ actor: ana, service: 'slack', appId: 'conauto' })).accessToken).toBe('key-conauto')
        expect((await getAccessToken.execute({ actor: ana, service: 'slack', appId: 'ecuaquimica' })).accessToken).toBe('key-ecuaquimica')
        expect((await getAccessToken.execute({ actor: ana, service: 'slack' })).accessToken).toBe('key-plain')
        await expect(getAccessToken.execute({ actor: ana, service: 'slack', appId: 'other' })).rejects.toMatchObject({ statusCode: 404 })
    })

    it('lists by service and narrows by the app', async () => {
        const ana = userIn()
        await createIntegration({ actor: ana, payload: connection('key-conauto', { appId: 'conauto' }) })
        await createIntegration({ actor: ana, payload: connection('key-ecuaquimica', { appId: 'ecuaquimica' }) })

        expect((await listIntegrations({ actor: ana, service: 'slack' })).items).toHaveLength(2)
        expect((await listIntegrations({ actor: ana, service: 'slack', appId: 'conauto' })).items.map(item => item.appId)).toEqual(['conauto'])
    })

    it('never changes the app of a connection', async () => {
        const ana = userIn()
        const { id } = await createIntegration({ actor: ana, payload: connection('key-conauto', { appId: 'conauto' }) })

        await updateIntegration({ actor: ana, id, payload: { appId: 'ecuaquimica', handle: 'ana@conauto.com' } })

        const [item] = (await listIntegrations({ actor: ana, service: 'slack', appId: 'conauto' })).items
        expect(item).toMatchObject({ appId: 'conauto', handle: 'ana@conauto.com' })
    })

    it('connects the same account through two apps and reconnects it through the same app', async () => {
        const ana = userIn()
        const handler = new IntegrationPurposeHandler({ appUrl: 'https://app' })
        const finish = (appId: string, refreshToken: string) => handler.complete({
            actor: ana,
            result: { accountId: 'u-1', handle: 'ana@mesa.com', accessToken: 'a', refreshToken, scopes: [] },
            state: { provider: 'slack', purpose: 'integration', service: 'slack', appId, redirectUri: 'x', codeVerifier: 'v', expiresAt: Date.now() + 1000 },
        })

        expect(await finish('conauto', 'r-1')).toContain('/success')
        expect(await finish('ecuaquimica', 'r-2')).toContain('/success')
        expect(await finish('conauto', 'r-3')).toContain('/success')

        const { items } = await listIntegrations({ actor: ana, service: 'slack' })

        expect(items.map(item => item.appId).sort()).toEqual(['conauto', 'ecuaquimica'])
    })
})
