import { ObjectId } from 'mongodb'
import { BaseEntity, BaseEntityProps } from '@common/base/base.entity'

export interface GroupProps extends BaseEntityProps {
    name?: string
    description?: string
}

export class Group extends BaseEntity {
    constructor (
        props: GroupProps,
        public name?: string,
        public description?: string,
    ) {
        super(props)
    }

    static fromJSON (json: GroupProps): Group {
        return new Group(json, BaseEntity.toText(json.name), BaseEntity.toText(json.description))
    }

    toJSON (): GroupProps {
        return { ...super.toJSON(), name: this.name, description: this.description }
    }
}

export interface GroupMembershipProps extends BaseEntityProps {
    groupId?: string | ObjectId
    userId?: string | ObjectId
}

export class GroupMembership extends BaseEntity {
    constructor (
        props: GroupMembershipProps,
        public groupId?: ObjectId,
        public userId?: ObjectId,
    ) {
        super(props)
    }

    static fromJSON (json: GroupMembershipProps): GroupMembership {
        return new GroupMembership(json, BaseEntity.toObjectId(json.groupId), BaseEntity.toObjectId(json.userId))
    }

    toJSON (): GroupMembershipProps {
        return { ...super.toJSON(), groupId: this.groupId, userId: this.userId }
    }
}

export interface GroupMemberView {
    userId: string
    email?: string
    firstName?: string
    lastName?: string
    avatarUrl?: string
    joinedAt?: Date
}

export enum GroupEventType {
    CREATED = 'group.created',
    UPDATED = 'group.updated',
    DELETED = 'group.deleted',
    MEMBER_ADDED = 'group.member_added',
    MEMBER_REMOVED = 'group.member_removed',
}

export interface GroupEventPayload {
    organizationId: string
    groupId: string
    userId?: string
}

export enum GroupLimit {
    NAME_LENGTH = 80,
    DESCRIPTION_LENGTH = 500,
}
