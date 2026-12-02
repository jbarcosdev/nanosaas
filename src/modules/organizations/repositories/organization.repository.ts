import { ObjectId } from 'mongodb'
import { IndexSpec, MongoRepository, OrgRole, Scope } from '@common/db'
import { UserRepository } from '@modules/users/repositories'
import { createInvitationToken, hashInvitationToken } from '../helpers/invitation-token'
import { organizationConfig } from '../helpers/organization-config'
import { InvitationProps, MemberView, Membership, MembershipProps, Organization, OrganizationProps } from '../entities'
import { getMembershipStore } from '../helpers/membership-cache'
import { membershipExtensions, organizationExtensions } from '../helpers/organization-extensions'
import { Collection } from '@common/db/collection'

const DAY_MS = 24 * 60 * 60 * 1000

const scope = (): Scope => Scope.system('organizations: access is decided by the membership of the user')

export class OrganizationRepository {
    public readonly organizations = new MongoRepository<OrganizationProps>({ collection: Collection.ORGANIZATIONS, protectedFields: ['personal', 'source', 'externalId', 'domains', 'properties', ...organizationExtensions.protectedPaths()] })
    public readonly memberships = new MongoRepository<MembershipProps>({ collection: Collection.MEMBERSHIPS, protectedFields: ['role', 'roles', 'source', 'properties', ...membershipExtensions.protectedPaths()] })
    public readonly invitations = new MongoRepository<InvitationProps>({ collection: Collection.INVITATIONS })

    constructor (private readonly users = new UserRepository()) {}

    async create (payload: OrganizationProps, userId: string): Promise<OrganizationProps> {
        const ownerId = this.organizations.parseId(userId)
        const organization = Organization.fromJSON({ ...payload, ownerId, createdBy: ownerId })
        const created = await this.organizations.createOne({ payload: organization.toJSON(), scope: scope() })
        await this.addMember(created._id, userId, OrgRole.OWNER)

        return { ...organization.toJSON(), _id: created._id } as OrganizationProps
    }

    async createWithoutOwner (payload: OrganizationProps, createdBy?: string): Promise<OrganizationProps> {
        const organization = Organization.fromJSON({ ...payload, ...(createdBy ? { createdBy: this.organizations.parseId(createdBy) } : {}) })
        const created = await this.organizations.createOne({ payload: organization.toJSON(), scope: scope() })

        return { ...organization.toJSON(), _id: created._id } as OrganizationProps
    }

    async findByExternalId (externalId: string): Promise<OrganizationProps | null> {
        return await this.organizations.findOne({ where: { externalId }, scope: scope() })
    }

    async findByDomain (domain: string): Promise<OrganizationProps | null> {
        return await this.organizations.findOne({ where: { domains: domain } as any, scope: scope() })
    }

    async listAll (): Promise<OrganizationProps[]> {
        return await this.organizations.findAll({ where: {}, options: { sortBy: { createdAt: 1 } }, scope: scope() })
    }

    async findPersonal (userId: string): Promise<OrganizationProps | null> {
        return await this.organizations.findOne({ where: { ownerId: this.organizations.parseId(userId), personal: true }, scope: scope() })
    }

    async update (organizationId: string, set: Record<string, unknown>, unset?: Record<string, unknown>): Promise<OrganizationProps | null> {
        return await this.organizations.patchOne({ where: { _id: this.organizations.parseId(organizationId) }, set, ...(unset ? { unset } : {}), scope: scope() })
    }

    async findById (organizationId: string): Promise<OrganizationProps | null> {
        const _id = this.organizations.parseId(organizationId)

        return _id ? await this.organizations.findOne({ where: { _id }, scope: scope() }) : null
    }

    async listForUser (userId: string): Promise<(OrganizationProps & { role: OrgRole, roles: string[] })[]> {
        const memberships = await this.memberships.findAll({ where: { userId: this.memberships.parseId(userId) }, scope: scope() })
        if (!memberships.length) return []

        const organizations = await this.organizations.findAll({ where: { _id: { $in: memberships.map(item => item.organizationId) } } as any, options: { sortBy: { createdAt: 1 } }, scope: scope() })

        return organizations.map(organization => ({ ...organization, role: memberships.find(item => String(item.organizationId) === String(organization._id))!.role as OrgRole, roles: memberships.find(item => String(item.organizationId) === String(organization._id))!.roles ?? [] }))
    }

    async findMembership (organizationId: string | undefined, userId: string): Promise<MembershipProps | null> {
        const orgId = this.memberships.parseId(organizationId)
        if (!orgId) return null

        return await this.memberships.findOne({ where: { organizationId: orgId, userId: this.memberships.parseId(userId) }, scope: scope() })
    }

    async firstMembership (userId: string): Promise<MembershipProps | null> {
        return await this.memberships.findOne({ where: { userId: this.memberships.parseId(userId) }, options: { sort: { createdAt: 1 } } as any, scope: scope() })
    }

    async listMembers (organizationId: string): Promise<MemberView[]> {
        const memberships = await this.memberships.findAll({ where: { organizationId: this.memberships.parseId(organizationId) }, options: { sortBy: { createdAt: 1 } }, scope: scope() })
        const users = await this.users._.findAll({ where: { _id: { $in: memberships.map(item => item.userId) } } as any, select: { email: 1, firstName: 1, lastName: 1, avatarUrl: 1 }, scope: scope() })

        return memberships.map(item => {
            const user = users.find(candidate => String(candidate._id) === String(item.userId))

            return { userId: String(item.userId), role: item.role as OrgRole, roles: item.roles ?? [], source: item.source, email: user?.email, firstName: user?.firstName, lastName: user?.lastName, avatarUrl: user?.avatarUrl, joinedAt: item.createdAt as Date | undefined }
        })
    }

    async addMember (organizationId: string | ObjectId | undefined, userId: string, role: OrgRole, roles?: string[], source?: string): Promise<boolean> {
        if (await this.findMembership(String(organizationId), userId)) return false

        await this.memberships.createOne({ payload: Membership.fromJSON({ organizationId: this.memberships.parseId(String(organizationId)), userId: this.memberships.parseId(userId), role, roles, source }).toJSON(), scope: scope() })
        await getMembershipStore().invalidateUser(userId)

        return true
    }

    async setRoles (organizationId: string, userId: string, roles: string[]): Promise<boolean> {
        const filter = { organizationId: this.memberships.parseId(organizationId), userId: this.memberships.parseId(userId), role: { $ne: OrgRole.OWNER } } as any
        const updated = roles.length
            ? await this.memberships.patchOne({ where: filter, set: { roles }, scope: scope() })
            : await this.memberships.patchOne({ where: filter, set: {}, unset: { roles: '' }, scope: scope() })

        await getMembershipStore().invalidateUser(userId)

        return Boolean(updated)
    }

    async setRole (organizationId: string, userId: string, role: OrgRole): Promise<boolean> {
        const updated = await this.memberships.patchOne({
            where: { organizationId: this.memberships.parseId(organizationId), userId: this.memberships.parseId(userId), role: { $ne: OrgRole.OWNER } } as any,
            set: { role },
            scope: scope(),
        })
        await getMembershipStore().invalidateUser(userId)

        return Boolean(updated)
    }

    async removeMember (organizationId: string, userId: string): Promise<boolean> {
        const deleted = await this.memberships.deleteOne({
            where: { organizationId: this.memberships.parseId(organizationId), userId: this.memberships.parseId(userId), role: { $ne: OrgRole.OWNER } } as any,
            scope: scope(),
        })

        await getMembershipStore().invalidateUser(userId)

        return deleted > 0
    }

    async countMembers (organizationId: string): Promise<number> {
        return await this.memberships.count({ where: { organizationId: this.memberships.parseId(organizationId) }, scope: scope() })
    }

    async createInvitation (organizationId: string, email: string, role: OrgRole, createdBy?: string, roles?: string[]): Promise<{ invitation: InvitationProps, token: string }> {
        const token = createInvitationToken()
        const payload: InvitationProps = {
            organizationId: this.invitations.parseId(organizationId),
            email,
            role,
            roles,
            tokenHash: hashInvitationToken(token),
            ...(createdBy ? { createdBy: this.invitations.parseId(createdBy) } : {}),
            expiresAt: new Date(Date.now() + organizationConfig.invitationDays * DAY_MS),
            acceptedAt: null,
        }
        const created = await this.invitations.createOne({ payload, scope: scope() })

        return { invitation: { ...payload, _id: created._id }, token }
    }

    async listInvitations (organizationId: string): Promise<InvitationProps[]> {
        return await this.invitations.findAll({
            where: { organizationId: this.invitations.parseId(organizationId), acceptedAt: null, expiresAt: { $gt: new Date() } } as any,
            select: { tokenHash: 0 },
            options: { sortBy: { createdAt: -1 } },
            scope: scope(),
        })
    }

    async revokeInvitation (organizationId: string, invitationId: string): Promise<void> {
        const _id = this.invitations.parseId(invitationId)
        if (!_id) return

        await this.invitations.deleteOne({ where: { _id, organizationId: this.invitations.parseId(organizationId), acceptedAt: null } as any, scope: scope() })
    }

    async findOpenInvitation (token: string): Promise<InvitationProps | null> {
        return await this.invitations.findOne({ where: { tokenHash: hashInvitationToken(token), acceptedAt: null, expiresAt: { $gt: new Date() } } as any, scope: scope() })
    }

    async findOpenInvitationsByEmail (email: string): Promise<InvitationProps[]> {
        return await this.invitations.findAll({ where: { email, acceptedAt: null, expiresAt: { $gt: new Date() } } as any, options: { sortBy: { createdAt: 1 } }, scope: scope() })
    }

    async markAccepted (invitationId: string | ObjectId | undefined): Promise<void> {
        await this.invitations.patchOne({ where: { _id: this.invitations.parseId(String(invitationId)) }, set: { acceptedAt: new Date() }, scope: scope() })
    }

    async deleteOrganization (organizationId: string): Promise<void> {
        const _id = this.organizations.parseId(organizationId)

        await this.memberships.deleteMany({ where: { organizationId: _id }, scope: scope() })
        await this.invitations.deleteMany({ where: { organizationId: _id }, scope: scope() })
        await this.organizations.deleteOne({ where: { _id }, scope: scope() })
        await getMembershipStore().invalidateOrganization(organizationId)
    }

    async removeUserMemberships (userId: string): Promise<void> {
        await this.memberships.deleteMany({ where: { userId: this.memberships.parseId(userId) }, scope: scope() })
        await getMembershipStore().invalidateUser(userId)
    }
}

export const ORGANIZATION_INDEXES: IndexSpec[] = [
    { collection: Collection.MEMBERSHIPS, indexes: [{ key: { organizationId: 1, userId: 1 }, unique: true }, { key: { userId: 1 } }] },
    { collection: Collection.INVITATIONS, indexes: [{ key: { tokenHash: 1 }, unique: true }, { key: { organizationId: 1 } }, { key: { expiresAt: 1 }, expireAfterSeconds: 60 * 60 * 24 * 30 }] },
    {
        collection: Collection.ORGANIZATIONS,
        indexes: [
            { key: { ownerId: 1 }, unique: true, partialFilterExpression: { personal: true } },
            { key: { externalId: 1 }, unique: true, partialFilterExpression: { externalId: { $type: 'string' } } },
            { key: { domains: 1 }, unique: true, partialFilterExpression: { domains: { $type: 'string' } } },
        ],
    },
]
