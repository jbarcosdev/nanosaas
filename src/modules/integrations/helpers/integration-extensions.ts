import { EntityExtension, ExtensionRegistry } from '@common/base/extension-registry'

export type IntegrationExtension<TProps = any, TValue = any> = EntityExtension<TProps, TValue>

export const integrationExtensions = new ExtensionRegistry()

export const registerIntegrationExtension = (extension: IntegrationExtension): void => integrationExtensions.register(extension)
