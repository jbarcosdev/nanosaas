import { EntityExtension, ExtensionLocation, ExtensionRegistry } from '@common/base/extension-registry'

export { ExtensionLocation as UserExtensionLocation }

export type UserExtension<TProps = any, TValue = any> = EntityExtension<TProps, TValue>

export const userExtensions = new ExtensionRegistry()

export const registerUserExtension = (extension: UserExtension): void => userExtensions.register(extension)
