import { getCurrency } from 'iso-data'
import { BaseEntity, BaseEntityProps } from '@common/base/base.entity'
import { UserPassword } from './user-password.value-object'
import { UserEmail } from './user-email.value-object'
import { UserPreferences, UserPreferencesProps } from './user-preferences'
import { UserPermissions, UserPermissionsProps } from './user-permissions'
import { applyExtensions, extensionsToJSON } from '@common/base/extension-registry'
import { userExtensions } from '../helpers/user-extensions'
import { UserRole, userRoles } from '../helpers/user-roles'

export { UserRole }

export interface UserExtensionProps {}

export interface UserExtensionValues {}

export interface UserProps extends BaseEntityProps, UserExtensionProps {
    firstName?: string
    middleName?: string
    lastName?: string
    email?: string
    avatarUrl?: string
    origin?: string
    externalId?: string
    password?: string
    role?: string
    disabledAt?: string | Date
    preferences?: UserPreferencesProps
    permissions?: UserPermissionsProps
    properties?: Record<string, unknown>
}

export interface User extends UserExtensionValues {}

export class User extends BaseEntity {
    public password?: string

    public clearedFields: Record<string, ''> = {}

    public role?: string

    public avatarUrl?: string

    public origin?: string

    public externalId?: string

    public disabledAt?: Date

    constructor (
        public readonly props: UserProps,
        public firstName?: string,
        public lastName?: string,
        public email?: string,
        password?: string,
        role?: string,
        public preferences?: UserPreferences,
        public permissions?: UserPermissions,
        public properties?: Record<string, unknown>,
    ) {
        super(props)
        this.password = password
        this.role = role
    }

    static fromJSON (json: UserProps) {
        const user = new User(
            json,
            BaseEntity.toText(json.firstName),
            BaseEntity.toText(json.lastName),
            UserEmail.create(json.email),
            json.password,
            userRoles.toValue(BaseEntity.toText(json.role)),
            json.preferences && UserPreferences.fromJSON(json.preferences),
            json.permissions && UserPermissions.fromJSON(json.permissions),
            json.properties && typeof json.properties === 'object' ? { ...json.properties } : undefined,
        )

        user.avatarUrl = BaseEntity.toText(json.avatarUrl)
        user.origin = BaseEntity.toText(json.origin)
        user.externalId = BaseEntity.toText(json.externalId)
        user.disabledAt = BaseEntity.toDate(json.disabledAt)

        applyExtensions(user, json, userExtensions)

        return user
    }

    toJSON (): UserProps {
        return {
            ...extensionsToJSON(this, userExtensions),
            ...super.toJSON(),
            firstName: this.firstName,
            lastName: this.lastName,
            email: this.email,
            avatarUrl: this.avatarUrl,
            origin: this.origin,
            externalId: this.externalId,
            password: this.password,
            role: this.role,
            disabledAt: this.disabledAt,
            preferences: this.preferences?.toJSON(),
            permissions: this.permissions?.toJSON(),
            properties: this.properties,
        }
    }

    static async create (props: UserProps): Promise<User> {
        if (props.preferences?.currency?.isoCode) {
            const currencyData = getCurrency(props.preferences.currency.isoCode)
            props.preferences.currency.label = currencyData?.name
            props.preferences.currency.symbol = currencyData?.symbol
        }

        if (props.password && !UserPassword.isHashed(props.password)) {
            props.password = await UserPassword.create(props.password)
        }

        const user = User.fromJSON(props)
        user.role = user.role || UserRole.USER
        return user
    }

    get fullName (): string {
        return [this.firstName, this.lastName].filter(Boolean).join(' ')
    }

    public async verifyPassword (password: string) : Promise<boolean> {
        return UserPassword.compare(password, String(this.password))
    }
}
