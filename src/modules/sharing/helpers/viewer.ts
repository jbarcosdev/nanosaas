import { Viewer } from '@common/base/share'
import { GroupRepository } from '@modules/groups/repositories'
import { OrganizationRepository } from '@modules/organizations/repositories'

export class ViewerResolver {
    constructor (
        private readonly organizations = new OrganizationRepository(),
        private readonly groups = new GroupRepository(),
    ) {}

    async resolve (userId: string): Promise<Viewer> {
        const [organizations, groupIds] = await Promise.all([this.organizations.listForUser(userId), this.groups.listGroupIdsOfUser(userId)])

        return { userId, organizationIds: organizations.map(item => String(item._id)), groupIds }
    }
}
