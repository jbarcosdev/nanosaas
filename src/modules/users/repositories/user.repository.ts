import { Patch, entityPatch } from '@common/base/utils'
import { IndexSpec, MongoRepository, QueryOptions, Scope } from '@common/db'
import { getDatabaseName } from '@common/config'
import { User, UserProps } from '../entities'
import { userExtensions } from '../helpers/user-extensions'
import { Collection } from '@common/db/collection'

export class UserRepository {
    public readonly _ = new MongoRepository<UserProps>({
        database: getDatabaseName,
        collection: Collection.USERS,
        scoped: true,
        ownerField: '_id',
        protectedFields: ['role', 'properties', 'avatarUrl', 'origin', 'externalId', 'disabledAt', ...userExtensions.protectedPaths()],
    })

    public async create (user: User, scope: Scope): Promise<User> {
        const { _id, ownerId, createdAt, createdBy } = await this._.createOne({ payload: user.toJSON(), scope })
        Object.assign(user, { _id, ownerId, createdAt, createdBy })
        return user
    }

    public async update (user: User, scope: Scope): Promise<UserProps | null> {
        const updated = await this._.patchOne({ scope, where: { _id: user._id }, ...entityPatch(user) })
        if (!updated) return null
        const { password, ...rest } = updated
        return rest
    }

    public async patchById (id: string, patch: Patch, scope: Scope): Promise<UserProps | null> {
        const updated = await this._.patchOne({ scope, where: { _id: this._.parseId(id) }, ...patch })
        if (!updated) return null
        const { password, ...rest } = updated
        return rest
    }

    public async findById (id: string, scope: Scope): Promise<UserProps | null> {
        return await this._.findOne({
            scope,
            where: { _id: this._.parseId(id) },
            select: { password: 0 },
        })
    }


    public async findByIds (ids: string[], scope: Scope): Promise<UserProps[]> {
        return await this._.findMany({
            scope,
            where: { _id: { $in: ids.map(id => this._.parseId(id)).filter(Boolean) } } as any,
            select: { password: 0 },
            options: { limit: ids.length },
        })
    }

    public async softDeleteById (id: string, scope: Scope, deletedReason?: string): Promise<UserProps | null> {
        const deleted = await this._.softDelete({ scope, where: { _id: this._.parseId(id) }, payload: { deletedReason } })
        if (!deleted) return null
        const { password, ...rest } = deleted
        return rest
    }

    public async deleteById (id: string, scope: Scope): Promise<number> {
        return await this._.deleteOne({ scope, where: { _id: this._.parseId(id) } })
    }

    public async findByProps (where: Partial<UserProps>, options: QueryOptions, scope: Scope): Promise<{ items: UserProps[], hasMore: boolean }> {
        return await this._.findManyPaginated({ scope, where, select: { password: 0 }, options })
    }

    public async findByIdWithPassword (id: string, scope: Scope): Promise<User | null> {
        const user = await this._.findOne({ scope, where: { _id: this._.parseId(id) } })
        if (!user) return null

        return await User.create(user)
    }

    public async findByExternalId (externalId: string, scope: Scope): Promise<UserProps | null> {
        return await this._.findOne({
            scope,
            where: { externalId },
            select: { password: 0 },
        })
    }

    public async findByEmailWithPassword (email: string, scope: Scope): Promise<User | null> {
        const input = this._.cleanInput(email)?.trim().toLowerCase()

        const user = await this._.findOne({
            scope,
            where: { email: input },
        })
        if (!user) return null

        return await User.create(user)
    }
}

export const USER_INDEXES: IndexSpec[] = [
    { collection: Collection.USERS, indexes: [{ key: { email: 1 }, unique: true }, { key: { externalId: 1 }, unique: true, partialFilterExpression: { externalId: { $type: 'string' } } }] },
]
