import { AsyncLocalStorage } from 'node:async_hooks'

export type Configs = Readonly<Record<string, string>>

export interface ConfigContextOptions {
    tenantId?: string
}

interface Store {
    configs: Configs
    tenantId?: string
}

const storage = new AsyncLocalStorage<Store>()

export const runWithConfigs = <T>(configs: Configs, fn: () => T, options: ConfigContextOptions = {}): T => storage.run({ configs, tenantId: options.tenantId }, fn)

export const getContextConfigs = (): Configs | undefined => storage.getStore()?.configs

export const getContextTenantId = (): string | undefined => storage.getStore()?.tenantId

export const runWithTenant = <T>(tenantId: string, configs: Configs, fn: () => T): T => runWithConfigs(configs, fn, { tenantId })
