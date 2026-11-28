import { configure, getAppName, getDatabaseName, getDatabaseUri, getEnvPrefix, getTokenIssuer, resetConfig, settingKey } from '@common/config'
import { reportError } from '@common/error'
import { setErrorReporter } from '@common/error/error-reporter'
import { runWithConfigs } from '@common/utils/config-context'

const environment: Record<string, string> = { NANOSAAS_DB_NAME: 'from_env', OPENLOOPS_DB_NAME: 'openloops_env' }

jest.mock('@common/utils/secret-manager', () => {
    const { getContextConfigs } = jest.requireActual('@common/utils/config-context')

    return { secretManager: { get: (key: string): string => (getContextConfigs() ? getContextConfigs()[key] : (global as any).__env?.[key]) ?? '' } }
})

describe('config', () => {
    beforeEach(() => {
        (global as any).__env = environment
    })

    afterEach(() => resetConfig())

    it('reads the settings with the NANOSAAS prefix by default', () => {
        expect(getEnvPrefix()).toBe('NANOSAAS')
        expect(settingKey('DB_NAME')).toBe('NANOSAAS_DB_NAME')
        expect(getDatabaseName()).toBe('from_env')
    })

    it('lets a solution set its own prefix, so its variables keep the brand', () => {
        configure({ envPrefix: 'OPENLOOPS' })

        expect(settingKey('DB_URI')).toBe('OPENLOOPS_DB_URI')
        expect(getDatabaseName()).toBe('openloops_env')
    })

    it('prefers what configure says over the environment outside a context', () => {
        configure({ dbName: 'configured' })

        expect(getDatabaseName()).toBe('configured')
    })

    it('prefers the context of the request over configure and never falls back to the environment of another tenant', () => {
        configure({ envPrefix: 'OPENLOOPS', dbName: 'configured', dbUri: 'mongodb://configured' })

        const inside = runWithConfigs({ OPENLOOPS_DB_NAME: 'agent_1', OPENLOOPS_TOKEN_ISSUER: 'agent-issuer' }, () => ({ name: getDatabaseName(), issuer: getTokenIssuer(), uri: getDatabaseUri() }))

        expect(inside).toEqual({ name: 'agent_1', issuer: 'agent-issuer', uri: 'mongodb://configured' })
    })

    it('ignores the variables of another prefix inside a context', () => {
        configure({ envPrefix: 'OPENLOOPS' })

        expect(runWithConfigs({ NANOSAAS_DB_NAME: 'wrong' }, () => getDatabaseName())).toBe('nanosaas')
    })
})

describe('the brand of the solution', () => {
    beforeEach(() => {
        (global as any).__env = { NANOSAAS_DB_NAME: 'from_env', OPENLOOPS_DB_NAME: 'openloops_env', MY_APP_DB_NAME: 'from_env_hyphen' }
    })

    afterEach(() => resetConfig())

    it('is nanosaas by default, in the prefix, the database and the issuer', () => {
        expect(getAppName()).toBe('nanosaas')
        expect(getEnvPrefix()).toBe('NANOSAAS')
        expect(getTokenIssuer()).toBe('nanosaas')
        expect(getDatabaseName()).toBe('from_env')
    })

    it('derives the prefix, the database and the issuer from the app name, with the prefix in capital letters', () => {
        configure({ appName: 'openloops' })

        expect(getEnvPrefix()).toBe('OPENLOOPS')
        expect(settingKey('DB_URI')).toBe('OPENLOOPS_DB_URI')
        expect(getTokenIssuer()).toBe('openloops')
        expect(getDatabaseName()).toBe('openloops_env')
    })

    it('turns a name that is not a valid variable into one', () => {
        configure({ appName: 'My App!' })

        expect(getEnvPrefix()).toBe('MY_APP')
        expect(getDatabaseName()).toBe('from_env_hyphen')
    })

    it('lets each setting be set apart from the name', () => {
        configure({ appName: 'airunr', envPrefix: 'OPENLOOPS', tokenIssuer: 'openloops', dbName: 'cloud' })

        expect(getAppName()).toBe('airunr')
        expect(getEnvPrefix()).toBe('OPENLOOPS')
        expect(getTokenIssuer()).toBe('openloops')
        expect(getDatabaseName()).toBe('cloud')
    })

    it('puts the name in the source of the reports of errors, unless the caller gives one', async () => {
        const reporter = jest.fn()
        setErrorReporter(reporter)
        configure({ appName: 'openloops' })

        await reportError(new Error('boom'))
        await reportError(new Error('mongo'), { source: 'mongo' })

        expect(reporter).toHaveBeenNthCalledWith(1, expect.any(Error), { source: 'openloops' })
        expect(reporter).toHaveBeenNthCalledWith(2, expect.any(Error), { source: 'mongo' })
        setErrorReporter(undefined)
    })
})
