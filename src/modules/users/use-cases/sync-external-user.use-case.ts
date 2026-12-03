import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Actor } from '@common/base/actor'
import { toPatch } from '@common/base/utils'
import { getPersonalOrganization } from '@common/config'
import { Scope } from '@common/db'
import { ErrorMessage, HttpStatus } from '@common/error'
import { eventBus } from '@common/events'
import { cleanAvatarUrl } from '@common/helpers'
import { AuthEventPayload, AuthEventType } from '@modules/authentication/helpers/auth-events'
import { EnsurePersonalOrganizationUseCase } from '@modules/organizations/use-cases/ensure-personal-organization.use-case'
import { User, UserOrigin, UserProps } from '../entities'
import { withDefaultPreferences } from '../helpers/default-preferences'
import { cleanExternalId } from '../helpers/external-id'
import { isPlaceholderEmail, placeholderEmailOf } from '../helpers/placeholder-email'
import { UserRepository } from '../repositories'

const DUPLICATE_KEY = 11000
const CONTACT_EMAIL_PATH = 'properties.contactEmail'

export interface ExternalProfile {
    email?: string
    firstName?: string
    lastName?: string
    avatarUrl?: string
    preferences?: UserProps['preferences']
}

export interface Params extends BaseUseCaseParams {
    externalId: string
    payload?: ExternalProfile
    placeholderDomain?: string
    origin?: string
}

export interface Output {
    user: UserProps
    created: boolean
}

interface Request {
    externalId: string
    profile: UserProps
    params: Params
    scope: Scope
}

export class SyncExternalUserUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly userRepository = new UserRepository(),
        private readonly ensurePersonalOrganization = new EnsurePersonalOrganizationUseCase(),
        private readonly events = eventBus,
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const externalId = cleanExternalId(params.externalId)
        const scope = params.scope ?? Scope.asAdmin(params.actor)
        const request: Request = { externalId, profile: await this.readProfile(params.payload), params, scope }

        const known = await this.userRepository.findByExternalId(externalId, scope)
        if (known) return { user: await this.update(known, request), created: false }

        return this.register(request)
    }

    private async readProfile (payload: ExternalProfile = {}): Promise<UserProps> {
        const { email, firstName, lastName, avatarUrl, preferences } = payload
        const user = await User.create({ email: email || undefined, firstName, lastName, preferences: preferences && structuredClone(preferences) })

        return {
            email: user.email,
            firstName: user.firstName,
            lastName: user.lastName,
            avatarUrl: avatarUrl ? cleanAvatarUrl(avatarUrl) : undefined,
            preferences: user.preferences?.toJSON(),
        }
    }

    private async update (current: UserProps, request: Request): Promise<UserProps> {
        const id = String(current._id)
        const { email } = request.profile
        if (!email) return this.patch(id, request.profile, {}, request.scope)

        const owner = await this.userRepository.findByEmailWithPassword(email, request.scope)
        if (owner && String(owner._id) !== id) return this.patch(id, this.withPlaceholder(request), {}, request.scope)

        const stale: Record<string, ''> = current.properties?.contactEmail ? { [CONTACT_EMAIL_PATH]: '' } : {}

        try {
            return await this.patch(id, request.profile, stale, request.scope)
        } catch (error) {
            if (!this.isDuplicate(error)) throw error

            return this.patch(id, this.withPlaceholder(request), {}, request.scope)
        }
    }

    private async register (request: Request): Promise<Output> {
        const { email } = request.profile
        const free = email && !await this.userRepository.findByEmailWithPassword(email, request.scope)
        const profile = free ? request.profile : this.withPlaceholder(request)

        try {
            return await this.create(profile, request)
        } catch (error) {
            if (!this.isDuplicate(error)) throw error

            const concurrent = await this.userRepository.findByExternalId(request.externalId, request.scope)
            if (concurrent) return { user: await this.update(concurrent, request), created: false }
            if (!free) this.throwEmailTaken()

            return this.create(this.withPlaceholder(request), request)
        }
    }

    private async create (profile: UserProps, { externalId, params, scope }: Request): Promise<Output> {
        const user = await User.create({
            ...profile,
            externalId,
            origin: params.origin ?? UserOrigin.EXTERNAL,
            preferences: withDefaultPreferences(profile.preferences, params.requestContext?.situation),
        })

        await this.userRepository.create(user, scope)

        const { password: _password, ...created } = user.toJSON()

        if (getPersonalOrganization()) await this.ensurePersonalOrganization.execute({ actor: Actor.fromClaims({ userId: String(created._id) }).withProfile(created) })

        await this.events.publish<AuthEventPayload>({ type: AuthEventType.USER_REGISTERED, payload: { userId: String(created._id), provider: created.origin } })

        return { user: created, created: true }
    }

    private withPlaceholder ({ externalId, profile, params }: Request): UserProps {
        const { email } = profile

        if (!params.placeholderDomain) {
            if (!email) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.MISSING_FIELDS })
            this.throwEmailTaken()
        }

        const contact = email && !isPlaceholderEmail(email) ? { properties: { contactEmail: email } } : {}

        return { ...profile, email: placeholderEmailOf(externalId, params.placeholderDomain!), ...contact }
    }

    private throwEmailTaken (): never {
        return this.throwHttpError({ statusCode: HttpStatus.CONFLICT, errorMessage: ErrorMessage.EMAIL_ALREADY_REGISTERED })
    }

    private isDuplicate (error: unknown): boolean {
        return (error as { code?: number }).code === DUPLICATE_KEY
    }

    private async patch (id: string, values: UserProps, unset: Record<string, ''>, scope: Scope): Promise<UserProps> {
        const updated = await this.userRepository.patchById(id, { set: toPatch(values).set, unset }, scope)
        if (!updated) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })

        return updated
    }
}
