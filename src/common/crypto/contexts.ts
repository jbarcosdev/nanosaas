import { CipherPurpose, decrypt, encrypt } from './cipher'

export const configContext = (name: string, tenantId?: string): string => `config:${tenantId ?? ''}:${name}`

export const dataContext = (collection: string, id: unknown, path: string): string => `${collection}:${String(id)}:${path}`

export const encryptConfigValue = (name: string, value: string, options: { tenantId?: string } = {}): string => encrypt(value, { purpose: CipherPurpose.CONFIG, context: configContext(name, options.tenantId) })

export const decryptConfigValue = (name: string, value: string, options: { tenantId?: string, allowPlaintext?: boolean } = {}): string => decrypt(value, { purpose: CipherPurpose.CONFIG, context: configContext(name, options.tenantId), allowPlaintext: options.allowPlaintext })
