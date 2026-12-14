import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { BaseEntity } from '@common/base/base.entity'
import { Scope } from '@common/db'
import { ErrorMessage, HttpStatus } from '@common/error'
import { eventBus } from '@common/events'
import { hashToken } from '@modules/authentication/helpers/tokens'
import { ApiKey, ApiKeyView } from '../entities'
import { ApiKeyEventPayload, ApiKeyEventType } from '../helpers/api-key-events'
import { ApiKeyPurpose, apiKeyPurposes } from '../helpers/api-key-purposes'
import { generateApiKey } from '../helpers/api-key-secrets'
import { ApiKeyRepository } from '../repositories'

const MAX_NAME_LENGTH = 100

export interface Params extends BaseUseCaseParams {
    payload: { name?: string, expiresAt?: string | Date | null }
    purpose?: string
    resourceId?: string
}

export type Output = ApiKeyView & { key: string }

export class IssueApiKeyUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly repository = new ApiKeyRepository(),
        private readonly now = () => new Date(),
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { actor, payload, resourceId, purpose = ApiKeyPurpose.API } = params
        const userId = actor?.userId
        if (!userId) this.throwError401()

        const definition = apiKeyPurposes.resolve(purpose)
        if (!definition) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.INVALID_API_KEY_PURPOSE, errorDetails: { value: purpose } })

        const name = BaseEntity.toText(payload?.name)?.slice(0, MAX_NAME_LENGTH)
        if (!name) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.MISSING_FIELDS, errorDetails: { fields: ['name'] } })

        const now = this.now()
        const expiresAt = BaseEntity.toDate(payload.expiresAt ?? undefined)
        if (expiresAt && expiresAt <= now) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.INVALID_EXPIRATION })

        const organizationId = actor!.activeOrganizationId
        await definition!.assertAllowed?.({ userId: userId!, organizationId })

        const scope = params.scope ?? Scope.system('the control fields of an api key are set from the actor that asks for it')
        const count = await this.repository.countUsable({ ownerId: userId, purpose, resourceId }, now, scope)
        if (count >= definition!.maxActive) this.throwHttpError({ statusCode: HttpStatus.CONFLICT, errorMessage: ErrorMessage.API_KEY_LIMIT_REACHED, errorDetails: { limit: definition!.maxActive } })

        const { key, hint } = generateApiKey()
        const apiKey = await this.repository.create(ApiKey.fromJSON({
            name,
            purpose,
            resourceId,
            keyHash: hashToken(key),
            hint,
            expiresAt,
            ownerId: userId,
            createdBy: userId,
            organizationId,
        }), scope)

        await eventBus.publish<ApiKeyEventPayload>({ type: ApiKeyEventType.CREATED, payload: { userId: userId!, apiKeyId: String(apiKey._id), purpose, resourceId, name: name! } })

        return { ...apiKey.toView(), key }
    }
}
