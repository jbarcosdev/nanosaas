import { IndexSpec, MongoRepository, QueryOptions, Scope } from '@common/db'
import { Collection } from '@common/db/collection'
import { Notification, NotificationProps } from '../entities'

export class NotificationRepository {
    public readonly _ = new MongoRepository<NotificationProps>({ collection: Collection.NOTIFICATIONS, scoped: true })

    public async create (notification: Notification, scope: Scope): Promise<Notification> {
        const { _id, ownerId, createdAt } = await this._.createOne({ payload: notification.toJSON(), scope })
        Object.assign(notification, { _id, ownerId, createdAt })

        return notification
    }

    public async createMany (notifications: Notification[], scope: Scope): Promise<void> {
        const insertedIds = await this._.createMany({ payload: notifications.map(notification => notification.toJSON()), scope })
        const createdAt = new Date()

        notifications.forEach((notification, index) => Object.assign(notification, { _id: insertedIds[index], createdAt }))
    }

    public async findById (id: string, scope: Scope): Promise<NotificationProps | null> {
        const _id = this._.parseId(id)
        if (!_id) return null

        return await this._.findOne({ scope, where: { _id } })
    }

    public async findByOwner (unreadOnly: boolean, options: QueryOptions, scope: Scope): Promise<{ items: NotificationProps[], hasMore: boolean }> {
        return await this._.findManyPaginated({ scope, where: (unreadOnly ? { readAt: null } : {}) as any, options })
    }

    public async countUnread (scope: Scope): Promise<number> {
        return await this._.count({ scope, where: { readAt: null } as any })
    }

    public async countUnseen (scope: Scope): Promise<number> {
        return await this._.count({ scope, where: { seenAt: null } as any })
    }

    public async markSeen (ids: string[] | undefined, now: Date, scope: Scope): Promise<number> {
        return await this._.updateMany({ scope, where: { seenAt: null, ...this.idsWhere(ids) } as any, payload: { seenAt: now } })
    }

    public async markRead (ids: string[] | undefined, now: Date, scope: Scope): Promise<number> {
        await this.markSeen(ids, now, scope)

        return await this._.updateMany({ scope, where: { readAt: null, ...this.idsWhere(ids) } as any, payload: { readAt: now } })
    }

    private idsWhere (ids: string[] | undefined): Record<string, unknown> {
        return ids ? { _id: { $in: ids.map(id => this._.parseId(id)) } } : {}
    }

    public async dismiss (id: string, scope: Scope): Promise<NotificationProps | null> {
        const _id = this._.parseId(id)
        if (!_id) return null

        return await this._.softDelete({ scope, where: { _id } })
    }
}

export const NOTIFICATION_INDEXES: IndexSpec[] = [{
    collection: Collection.NOTIFICATIONS,
    indexes: [
        { key: { ownerId: 1, createdAt: -1 } },
        { key: { ownerId: 1, readAt: 1 } },
        { key: { ownerId: 1, seenAt: 1 } },
        { key: { expiresAt: 1 }, expireAfterSeconds: 0, sparse: true },
    ],
}]
