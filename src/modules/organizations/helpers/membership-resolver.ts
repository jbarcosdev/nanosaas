import { getMembershipStore, MembershipStore } from './membership-cache'
import { MembershipProps } from '../entities'
import { OrganizationRepository } from '../repositories'

export class MembershipResolver {
    constructor (
        private readonly repository = new OrganizationRepository(),
        private readonly store?: MembershipStore,
    ) {}

    async resolve (userId: string, organizationId?: string): Promise<MembershipProps | null> {
        const cache = this.store ?? getMembershipStore()
        const cached = await cache.get(userId, organizationId)
        if (cached) return cached

        const membership = organizationId ? await this.repository.findMembership(organizationId, userId) : await this.repository.firstMembership(userId)
        if (membership) await cache.set(userId, organizationId, membership)

        return membership
    }
}
