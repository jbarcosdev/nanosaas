import { EntityExtension, ExtensionRegistry } from '@common/base/extension-registry'

export type OrganizationExtension<TProps = any, TValue = any> = EntityExtension<TProps, TValue>

export const organizationExtensions = new ExtensionRegistry()

export const registerOrganizationExtension = (extension: OrganizationExtension): void => organizationExtensions.register(extension)

export const membershipExtensions = new ExtensionRegistry()

export const registerMembershipExtension = (extension: OrganizationExtension): void => membershipExtensions.register(extension)
