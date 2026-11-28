import { EntityExtension, ExtensionRegistry } from '@common/base/extension-registry'

export type ActivityExtension<TProps = any, TValue = any> = EntityExtension<TProps, TValue>

export const activityExtensions = new ExtensionRegistry()

export const registerActivityExtension = (extension: ActivityExtension): void => activityExtensions.register(extension)
