import { ObjectId } from 'mongodb'
import { Actor, ActorProfile } from '@common/base/actor'
import { OrgRole } from '@common/db'

export const actorFor = (profile: ActorProfile & { _id?: ObjectId | string }, organizationId?: string, role?: OrgRole, roles: string[] = []): Actor => {
    const actor = Actor.fromClaims({ userId: String(profile._id ?? new ObjectId()) }).withProfile(profile)

    return organizationId && role ? actor.withOrganization(organizationId, role, roles) : actor
}
