import { ObjectId } from 'mongodb'
import { getTimezone } from 'iso-data'
import { getMongoDBClient } from '@common/db/mongo-db.client'
import { getDatabaseName } from '@common/config'
import { logger } from '@common/logger'
import { OrgRole } from '@common/db/org-role'
import { roles as roleCatalog } from './role-catalog'
import { User, UserProps, UserRole } from '@modules/users/entities/user.entity'
import { Collection, collectionName } from '@common/db/collection'

/** @deprecated Use Actor and profileOf. Removed in 0.3.0. */
export class CurrentUser extends User {
    public activeOrganizationId?: string

    public activeOrganizationRole?: OrgRole

    public activeRoles: string[] = []

    public activePermissions: ReadonlySet<string> = new Set()

    static async asyncFromDB (userId: string): Promise<CurrentUser | undefined> {
        if (!userId) return undefined

        const mongoDBClient = getMongoDBClient()
        if (!mongoDBClient) throw new Error('[Current User] Database client not found')
        const db = await mongoDBClient.db(getDatabaseName())

        let user: UserProps | null

        try {
            user = await db.collection(collectionName(Collection.USERS)).findOne(
                { _id: new ObjectId(userId), deletedAt: null, archivedAt: null },
                { projection: { password: 0 } },
            )
        } catch (error: any) {
            logger.error({ userId, error }, '[Current User] Error fetching user with ID')
            throw error
        }

        if (!user) {
            logger.warn({ userId }, '[Current User] User not found in database')
            return undefined
        }

        return CurrentUser.fromJSON(user) as CurrentUser
    }

    static fromJSON (json: UserProps): CurrentUser {
        const user = User.fromJSON(json)
        return Object.assign(new CurrentUser(user.props), user)
    }

    public setActiveOrganization (organizationId: string, role: OrgRole, roles: string[] = []): this {
        this.activeOrganizationId = organizationId
        this.activeOrganizationRole = role
        this.activeRoles = [...roles]
        this.activePermissions = roleCatalog.permissionsOf(role, roles)

        return this
    }

    public can (...required: string[]): boolean {
        return required.length > 0 && required.every(permission => this.activePermissions.has(permission))
    }

    get userId (): string | undefined {
        return this._id?.toString()
    }

    get language (): string | undefined {
        return this.preferences?.language?.isoCode
    }

    get hasPushNotificationsPermission (): boolean {
        return this.permissions?.notifications ?? false
    }

    get timezoneOffset () {
        return getTimezone(this.preferences?.timezone?.ianaIdentifier)?.offset ?? 0
    }

    public isAdmin (): boolean {
        return this.role === UserRole.ADMIN
    }

}

export interface CurrentUserProps extends UserProps {}
