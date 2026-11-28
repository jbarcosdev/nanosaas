import { EntityExtension, ExtensionRegistry } from '@common/base/extension-registry'

export type BillingExtension<TProps = any, TValue = any> = EntityExtension<TProps, TValue>

export const billingAccountExtensions = new ExtensionRegistry()

export const subscriptionExtensions = new ExtensionRegistry()

export const registerBillingAccountExtension = (extension: BillingExtension): void => billingAccountExtensions.register(extension)

export const registerSubscriptionExtension = (extension: BillingExtension): void => subscriptionExtensions.register(extension)
