import { encryptConfigValue, DecryptionError } from '@common/crypto'
import { getContextTenantId, runWithConfigs, runWithTenant } from '@common/utils/config-context'

const { secretManager } = jest.requireActual('@common/utils/secret-manager') as typeof import('@common/utils/secret-manager')

describe('config context', () => {
    it('keeps the configs of two tenants apart in the same process', async () => {
        const read = (name: string) => async () => {
            await new Promise(resolve => setTimeout(resolve, 5))
            return secretManager.get('NANOSAAS_DB_NAME') + ':' + name
        }

        const [a, b] = await Promise.all([
            runWithConfigs({ NANOSAAS_DB_NAME: 'agent_a' }, read('a')),
            runWithConfigs({ NANOSAAS_DB_NAME: 'agent_b' }, read('b')),
        ])

        expect(a).toBe('agent_a:a')
        expect(b).toBe('agent_b:b')
    })

    it('falls back to the environment outside of a context', () => {
        process.env.SOME_KEY = 'from-env'

        expect(secretManager.get('SOME_KEY')).toBe('from-env')
        expect(runWithConfigs({}, () => secretManager.get('SOME_KEY'))).toBe('')
    })

    it('decrypts the values of a context, tied to the tenant and to the name of the setting', () => {
        const secret = encryptConfigValue('JWT_SECRET', 'the-secret', { tenantId: 'agent-1' })

        expect(secret.startsWith('ENC:v2:')).toBe(true)
        expect(runWithConfigs({ JWT_SECRET: secret, PLAIN: 'plain' }, () => [secretManager.get('JWT_SECRET'), secretManager.get('PLAIN')], { tenantId: 'agent-1' })).toEqual(['the-secret', 'plain'])
    })

    it('refuses a value that was moved to another tenant or to another setting', () => {
        const secret = encryptConfigValue('JWT_SECRET', 'the-secret', { tenantId: 'agent-1' })

        expect(() => runWithConfigs({ JWT_SECRET: secret }, () => secretManager.get('JWT_SECRET'), { tenantId: 'agent-2' })).toThrow(DecryptionError)
        expect(() => runWithConfigs({ JWT_SECRET: secret }, () => secretManager.get('JWT_SECRET'))).toThrow(DecryptionError)
        expect(() => runWithConfigs({ OTHER_SECRET: secret }, () => secretManager.get('OTHER_SECRET'), { tenantId: 'agent-1' })).toThrow(DecryptionError)
    })

    it('does not answer from the cache of another tenant, even for the same name', () => {
        const first = { JWT_SECRET: encryptConfigValue('JWT_SECRET', 'one', { tenantId: 'a' }) }
        const second = { JWT_SECRET: encryptConfigValue('JWT_SECRET', 'two', { tenantId: 'b' }) }

        expect(runWithConfigs(first, () => secretManager.get('JWT_SECRET'), { tenantId: 'a' })).toBe('one')
        expect(runWithConfigs(second, () => secretManager.get('JWT_SECRET'), { tenantId: 'b' })).toBe('two')
        expect(runWithConfigs(first, () => secretManager.get('JWT_SECRET'), { tenantId: 'a' })).toBe('one')
    })

    it('knows the tenant of the request', () => {
        expect(getContextTenantId()).toBeUndefined()
        expect(runWithConfigs({}, () => getContextTenantId(), { tenantId: 'agent-1' })).toBe('agent-1')
    })

    it('runs a function for one tenant with its configs and its id', () => {
        const read = () => ({ tenantId: getContextTenantId(), name: secretManager.get('NANOSAAS_DB_NAME') })

        expect(runWithTenant('agent-2', { NANOSAAS_DB_NAME: 'agent_2' }, read)).toEqual({ tenantId: 'agent-2', name: 'agent_2' })
    })
})
