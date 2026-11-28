import { IndexSpec, MongoRepository, QueryOptions, Scope } from '@common/db'
import { activityExtensions } from '../helpers/activity-extensions'
import { Activity, ActivityProps } from '../entities'
import { Collection } from '@common/db/collection'

export class ActivityRepository {
    public readonly _ = new MongoRepository<ActivityProps>({ collection: Collection.ACTIVITIES, scoped: true, tenant: true, protectedFields: [...activityExtensions.protectedPaths()] })

    public async create (activity: Activity, scope: Scope): Promise<Activity> {
        const { _id, ownerId, organizationId, createdAt, createdBy } = await this._.createOne({ payload: activity.toJSON(), scope })
        Object.assign(activity, { _id, ownerId, organizationId, createdAt, createdBy })

        return activity
    }

    public async findByProps (where: Record<string, unknown>, options: QueryOptions, scope: Scope): Promise<{ items: ActivityProps[], hasMore: boolean }> {
        return await this._.findManyPaginated({ scope, where: where as Partial<ActivityProps>, options })
    }

    public async findLast (scope: Scope): Promise<ActivityProps | null> {
        return await this._.findOne({ scope, options: { sort: { createdAt: -1 } } as any })
    }
}

export const ACTIVITY_INDEXES: IndexSpec[] = [{
    collection: Collection.ACTIVITIES,
    indexes: [
        { key: { ownerId: 1, createdAt: -1 } },
        { key: { organizationId: 1, createdAt: -1 }, sparse: true },
        { key: { type: 1, createdAt: -1 } },
        { key: { expiresAt: 1 }, expireAfterSeconds: 0, sparse: true },
    ],
}]
