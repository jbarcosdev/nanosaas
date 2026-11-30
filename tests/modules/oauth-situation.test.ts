import { RequestContext } from '@common/base/request-context'
import { AuthorizationState, OAuthStateStore } from '@modules/oauth/helpers/authorization-state'
import { OAuthState } from '@modules/oauth/entities'
import { OAuthProviderRegistry } from '@modules/oauth/providers'
import { OAuthPurposeRegistry } from '@modules/oauth/purposes'
import { CompleteAuthorizationUseCase } from '@modules/oauth/use-cases/complete-authorization.use-case'
import { StartAuthorizationUseCase } from '@modules/oauth/use-cases/start-authorization.use-case'

class MemoryStateStore implements OAuthStateStore {
    items = new Map<string, OAuthState>()

    async save (id: string, state: OAuthState) { this.items.set(id, state) }
    async take (id: string) {
        const state = this.items.get(id)
        this.items.delete(id)

        return state
    }
}

describe('the situation of the browser that starts a social login', () => {
    const complete = jest.fn(async (_input: any) => 'https://app/success')
    const states = new AuthorizationState(new MemoryStateStore())
    const providers = new OAuthProviderRegistry()
    const purposes = new OAuthPurposeRegistry()

    providers.register({
        provider: 'google',
        supports: () => true,
        authorizationUrl: () => 'https://accounts.example/authorize',
        exchangeCode: async () => ({ accountId: '1', handle: 'ana@mail.com', accessToken: 'a', scopes: [] }),
        refreshAccessToken: async () => ({ accessToken: 'a', scopes: [] }),
        missingScopes: () => [],
    })
    purposes.register({ purpose: 'login', requiresUser: false, requiresRefreshToken: false, prepare: async () => ({}), complete, failure: () => 'https://app/error' })

    const start = (situation?: Record<string, string>) => new StartAuthorizationUseCase(states, providers, purposes).execute({ provider: 'google', payload: { purpose: 'login', service: 'login' }, ...(situation ? { requestContext: RequestContext.fromJSON({ situation }) } : {}) })
    const finish = (state: string, situation?: Record<string, string>) => new CompleteAuthorizationUseCase(states, providers, purposes).execute({ provider: 'google', code: 'c', state, ...(situation ? { requestContext: RequestContext.fromJSON({ situation }) } : {}) })

    const stateOf = async (situation?: Record<string, string>): Promise<string> => {
        const calls = jest.spyOn(states, 'create')
        await start(situation)
        const created = await calls.mock.results[calls.mock.results.length - 1].value
        calls.mockRestore()

        return created
    }

    beforeEach(() => complete.mockClear())

    it('reaches the purpose when the callback of the provider brings none', async () => {
        await finish(await stateOf({ timezone: 'America/Bogota', locale: 'es-CO' }))

        expect(complete.mock.calls[0][0].requestContext.situation).toMatchObject({ timezone: 'America/Bogota', locale: 'es-CO' })
    })

    it('does not replace the situation that the callback brings', async () => {
        await finish(await stateOf({ timezone: 'America/Bogota' }), { timezone: 'Asia/Tokyo' })

        expect(complete.mock.calls[0][0].requestContext.situation.timezone).toBe('Asia/Tokyo')
    })

    it('leaves the purpose without situation when nothing was reported', async () => {
        await finish(await stateOf())

        expect(complete.mock.calls[0][0].requestContext?.situation?.timezone).toBeUndefined()
    })
})
