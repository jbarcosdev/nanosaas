import { ActorLike, ActorProfile } from '@common/base/actor'
import { Scope } from '@common/db'
import { ErrorMessage, HttpError, HttpStatus } from '@common/error'
import { UserRepository } from '../repositories'

export async function profileOf (actor: ActorLike | undefined, repository = new UserRepository()): Promise<ActorProfile> {
    if (!actor?.userId) throw new HttpError({ statusCode: HttpStatus.UNAUTHORIZED, errorMessage: ErrorMessage.NOT_AUTHORIZED })
    if (actor.profile) return actor.profile

    const profile = await repository.findById(actor.userId, Scope.self(actor))
    if (!profile) throw new HttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })

    return profile as ActorProfile
}
