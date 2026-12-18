import { MongoRepository, Scope } from '@common/db'
import { Collection } from '@common/db/collection'
import { NotificationPreference, NotificationPreferenceProps } from '../entities'

export class NotificationPreferenceRepository {
    public readonly _ = new MongoRepository<NotificationPreferenceProps>({ collection: Collection.NOTIFICATION_PREFERENCES, scoped: true })

    public async findByOwner (scope: Scope): Promise<NotificationPreferenceProps[]> {
        return await this._.findAll({ scope })
    }

    public async findDisabled (userId: string, scope: Scope): Promise<NotificationPreferenceProps[]> {
        return await this._.findAll({ scope, where: { ownerId: this._.parseId(userId), enabled: false } as any })
    }

    public async save (preference: NotificationPreference, scope: Scope): Promise<void> {
        const where = { type: preference.type, channel: preference.channel } as Partial<NotificationPreferenceProps>
        const current = await this._.findOne({ scope, where })

        if (current) await this._.patchOne({ scope, where: { _id: current._id } as any, set: { enabled: preference.enabled } })
        else await this._.createOne({ payload: preference.toJSON(), scope })
    }
}
