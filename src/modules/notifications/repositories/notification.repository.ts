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

    public async findByOwner (unreadOnly: boolean, options: QueryOptions, scope: Scope): Promise<{ items: NotificationProps[], hasMore: boolean }> {
        return await this._.findManyPaginated({ scope, where: (unreadOnly ? { readAt: null } : {}) as any, options })
    }

    public async countUnread (scope: Scope): Promise<number> {
        return await this._.count({ scope, where: { readAt: null } as any })
    }

    public async markRead (ids: string[] | undefined, now: Date, scope: Scope): Promise<number> {
        const where = { readAt: null, ...(ids ? { _id: { $in: ids.map(id => this._.parseId(id)) } } : {}) }

        return await this._.updateMany({ scope, where: where as any, payload: { readAt: now } })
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
        { key: { expiresAt: 1 }, expireAfterSeconds: 0, sparse: true },
    ],
}, {
    collection: Collection.NOTIFICATION_PREFERENCES,
    indexes: [
        { key: { ownerId: 1, type: 1, channel: 1 }, unique: true },
    ],
}]
