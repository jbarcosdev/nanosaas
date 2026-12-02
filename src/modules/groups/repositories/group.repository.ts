import { IndexSpec, MongoRepository, Scope } from '@common/db'
import { Collection } from '@common/db/collection'
import { UserRepository } from '@modules/users/repositories'
import { Group, GroupMembership, GroupMembershipProps, GroupMemberView, GroupProps } from '../entities'

const scope = (): Scope => Scope.system('groups: access is decided by the membership of the user in the organization')

export class GroupRepository {
    public readonly groups = new MongoRepository<GroupProps>({ collection: Collection.GROUPS })
    public readonly members = new MongoRepository<GroupMembershipProps>({ collection: Collection.GROUP_MEMBERSHIPS })

    constructor (private readonly users = new UserRepository()) {}

    async create (organizationId: string, payload: GroupProps, userId?: string): Promise<GroupProps> {
        const group = Group.fromJSON({ ...payload, organizationId, ...(userId ? { ownerId: userId, createdBy: userId } : {}) })
        const created = await this.groups.createOne({ payload: group.toJSON(), scope: scope() })

        return { ...group.toJSON(), _id: created._id }
    }

    async list (organizationId: string): Promise<GroupProps[]> {
        return await this.groups.findAll({ where: { organizationId: this.groups.parseId(organizationId) }, options: { sortBy: { name: 1 } }, scope: scope() })
    }

    async findById (organizationId: string, groupId: string): Promise<GroupProps | null> {
        const _id = this.groups.parseId(groupId)

        return _id ? await this.groups.findOne({ where: { _id, organizationId: this.groups.parseId(organizationId) }, scope: scope() }) : null
    }

    async isNameTaken (organizationId: string, name: string, exceptGroupId?: string): Promise<boolean> {
        const wanted = name.toLowerCase()

        return (await this.list(organizationId)).some(group => String(group._id) !== exceptGroupId && group.name?.toLowerCase() === wanted)
    }

    async update (organizationId: string, groupId: string, set: Record<string, unknown>, unset?: Record<string, unknown>): Promise<GroupProps | null> {
        return await this.groups.patchOne({ where: { _id: this.groups.parseId(groupId), organizationId: this.groups.parseId(organizationId) } as any, set, ...(unset ? { unset } : {}), scope: scope() })
    }

    async remove (organizationId: string, groupId: string): Promise<void> {
        const filter = { organizationId: this.groups.parseId(organizationId) }

        await this.members.deleteMany({ where: { ...filter, groupId: this.groups.parseId(groupId) } as any, scope: scope() })
        await this.groups.deleteOne({ where: { ...filter, _id: this.groups.parseId(groupId) } as any, scope: scope() })
    }

    async addMember (organizationId: string, groupId: string, userId: string): Promise<void> {
        if (await this.findMember(organizationId, groupId, userId)) return

        const membership = GroupMembership.fromJSON({ organizationId, groupId, userId })

        await this.members.createOne({ payload: membership.toJSON(), scope: scope() })
    }

    async removeMember (organizationId: string, groupId: string, userId: string): Promise<boolean> {
        return await this.members.deleteOne({ where: this.memberFilter(organizationId, groupId, userId) as any, scope: scope() }) > 0
    }

    async listMembers (organizationId: string, groupId: string): Promise<GroupMemberView[]> {
        const memberships = await this.members.findAll({ where: { organizationId: this.members.parseId(organizationId), groupId: this.members.parseId(groupId) } as any, options: { sortBy: { createdAt: 1 } }, scope: scope() })
        const users = await this.users._.findAll({ where: { _id: { $in: memberships.map(item => item.userId) } } as any, select: { email: 1, firstName: 1, lastName: 1, avatarUrl: 1 }, scope: scope() })

        return memberships.map(item => {
            const user = users.find(candidate => String(candidate._id) === String(item.userId))

            return { userId: String(item.userId), email: user?.email, firstName: user?.firstName, lastName: user?.lastName, avatarUrl: user?.avatarUrl, joinedAt: item.createdAt as Date | undefined }
        })
    }

    async listGroupsOfUser (organizationId: string, userId: string): Promise<GroupProps[]> {
        const memberships = await this.members.findAll({ where: { organizationId: this.members.parseId(organizationId), userId: this.members.parseId(userId) } as any, scope: scope() })
        if (!memberships.length) return []

        return await this.groups.findAll({ where: { _id: { $in: memberships.map(item => item.groupId) } } as any, options: { sortBy: { name: 1 } }, scope: scope() })
    }

    async listGroupIdsOfUser (userId: string): Promise<string[]> {
        const memberships = await this.members.findAll({ where: { userId: this.members.parseId(userId) } as any, scope: scope() })

        return memberships.map(item => String(item.groupId))
    }

    async removeUserFromOrganization (organizationId: string, userId: string): Promise<void> {
        await this.members.deleteMany({ where: { organizationId: this.members.parseId(organizationId), userId: this.members.parseId(userId) } as any, scope: scope() })
    }

    async removeUser (userId: string): Promise<void> {
        await this.members.deleteMany({ where: { userId: this.members.parseId(userId) } as any, scope: scope() })
    }

    async removeOrganization (organizationId: string): Promise<void> {
        const filter = { organizationId: this.groups.parseId(organizationId) } as any

        await this.members.deleteMany({ where: filter, scope: scope() })
        await this.groups.deleteMany({ where: filter, scope: scope() })
    }

    private async findMember (organizationId: string, groupId: string, userId: string): Promise<GroupMembershipProps | null> {
        return await this.members.findOne({ where: this.memberFilter(organizationId, groupId, userId) as any, scope: scope() })
    }

    private memberFilter (organizationId: string, groupId: string, userId: string) {
        return { organizationId: this.members.parseId(organizationId), groupId: this.members.parseId(groupId), userId: this.members.parseId(userId) }
    }
}

export const GROUP_INDEXES: IndexSpec[] = [
    { collection: Collection.GROUPS, indexes: [{ key: { organizationId: 1, name: 1 }, unique: true }] },
    { collection: Collection.GROUP_MEMBERSHIPS, indexes: [{ key: { groupId: 1, userId: 1 }, unique: true }, { key: { organizationId: 1, userId: 1 } }, { key: { userId: 1 } }] },
]
