import { ObjectId } from 'mongodb'
import { applyExtensions, extensionsToJSON } from '@common/base/extension-registry'
import { BaseEntity, BaseEntityProps } from '@common/base/base.entity'
import { OrgRole } from '@common/db/org-role'
import { cleanDomains } from '../helpers/domains'
import { membershipExtensions, organizationExtensions } from '../helpers/organization-extensions'

export interface OrganizationExtensionProps {}

export interface OrganizationExtensionValues {}

export interface MembershipExtensionProps {}

export interface MembershipExtensionValues {}

export interface OrganizationProps extends BaseEntityProps, OrganizationExtensionProps {
    name?: string
    avatarUrl?: string
    personal?: boolean
    source?: string
    externalId?: string
    domains?: string[]
    properties?: Record<string, unknown>
}

export interface Organization extends OrganizationExtensionValues {}

export class Organization extends BaseEntity {
    public avatarUrl?: string

    public source?: string

    public externalId?: string

    public domains?: string[]

    constructor (
        props: OrganizationProps,
        public name?: string,
        public personal?: boolean,
        public properties?: Record<string, unknown>,
    ) {
        super(props)
    }

    static fromJSON (json: OrganizationProps): Organization {
        const organization = new Organization(json, BaseEntity.toText(json.name), json.personal === true ? true : undefined, json.properties ? { ...json.properties } : undefined)
        organization.avatarUrl = BaseEntity.toText(json.avatarUrl)
        organization.source = BaseEntity.toText(json.source)
        organization.externalId = BaseEntity.toText(json.externalId)
        organization.domains = cleanDomains(json.domains)
        applyExtensions(organization, json, organizationExtensions)

        return organization
    }

    toJSON (): OrganizationProps {
        return { ...extensionsToJSON(this, organizationExtensions), ...super.toJSON(), name: this.name, avatarUrl: this.avatarUrl, personal: this.personal, source: this.source, externalId: this.externalId, domains: this.domains, properties: this.properties }
    }
}

export interface MembershipProps extends BaseEntityProps, MembershipExtensionProps {
    userId?: string | ObjectId
    role?: OrgRole
    roles?: string[]
    source?: string
    properties?: Record<string, unknown>
}

export interface Membership extends MembershipExtensionValues {}

export class Membership extends BaseEntity {
    public source?: string

    constructor (
        props: MembershipProps,
        public userId?: ObjectId,
        public role?: OrgRole,
        public properties?: Record<string, unknown>,
        public roles?: string[],
    ) {
        super(props)
    }

    static fromJSON (json: MembershipProps): Membership {
        const membership = new Membership(json, BaseEntity.toObjectId(json.userId), BaseEntity.toEnum(OrgRole, json.role), json.properties ? { ...json.properties } : undefined, json.roles?.length ? [...new Set(json.roles)] : undefined)
        membership.source = BaseEntity.toText(json.source)
        applyExtensions(membership, json, membershipExtensions)

        return membership
    }

    toJSON (): MembershipProps {
        return { ...extensionsToJSON(this, membershipExtensions), ...super.toJSON(), userId: this.userId, role: this.role, roles: this.roles, source: this.source, properties: this.properties }
    }
}

export interface InvitationProps extends BaseEntityProps {
    email?: string
    role?: OrgRole
    roles?: string[]
    tokenHash?: string
    expiresAt?: Date
    acceptedAt?: Date | null
}

export interface OrganizationView {
    _id: string
    name?: string
    avatarUrl?: string
    role: OrgRole
    roles: string[]
    permissions: string[]
    personal?: boolean
    source?: string
    externalId?: string
    domains?: string[]
}

export interface OrganizationRecord {
    _id: string
    name?: string
    avatarUrl?: string
    personal?: boolean
    source?: string
    externalId?: string
    domains?: string[]
    createdAt?: Date
    createdBy?: string
}

export interface MemberView {
    userId: string
    role: OrgRole
    roles: string[]
    source?: string
    email?: string
    firstName?: string
    lastName?: string
    avatarUrl?: string
    joinedAt?: Date
}

export enum MembershipSource {
    INVITATION = 'invitation',
}

export enum OrganizationEventType {
    CREATED = 'organization.created',
    DELETED = 'organization.deleted',
    MEMBER_ADDED = 'organization.member_added',
    MEMBER_REMOVED = 'organization.member_removed',
    MEMBER_ROLES_CHANGED = 'organization.member_roles_changed',
}

export interface OrganizationEventPayload {
    organizationId: string
    userId?: string
}
