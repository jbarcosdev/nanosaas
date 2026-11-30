import { EventBus, eventBus } from '@common/events'
import { OrganizationEventPayload, OrganizationEventType } from '@modules/organizations'
import { GroupRepository } from '../repositories'

export function registerGroupSubscribers (bus: EventBus = eventBus, repository = new GroupRepository()): void {
    bus.subscribe<OrganizationEventPayload>(OrganizationEventType.MEMBER_REMOVED, async ({ payload }) => {
        if (payload.userId) await repository.removeUserFromOrganization(payload.organizationId, payload.userId)
    })

    bus.subscribe<OrganizationEventPayload>(OrganizationEventType.DELETED, async ({ payload }) => {
        await repository.removeOrganization(payload.organizationId)
    })
}
