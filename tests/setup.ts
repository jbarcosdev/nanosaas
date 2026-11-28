process.env.NANOSAAS_ENCRYPTION_KEY_V1 = 'a-random-key-for-the-tests-0123456789abcdef'

jest.mock('@common/utils/secret-manager', () => ({
    secretManager: { get: (key: string): string => (key === 'JWT_SECRET' ? 'test-secret' : '') },
}))

jest.mock('@common/logger', () => {
    class Logger {
        debug (): void {}
        info (): void {}
        warn (): void {}
        error (): void {}
        fatal (): void {}
        trace (): void {}
        child (): Logger { return this }
    }

    return { __esModule: true, Logger, logger: new Logger(), default: new Logger() }
})
