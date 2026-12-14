import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { ErrorMessage, HttpStatus } from '@common/error'
import { hashToken } from '@modules/authentication/helpers/tokens'
import { UserRepository } from '@modules/users/repositories'
import { ApiKey } from '../entities'
import { ApiKeyHolder, ApiKeyPurpose, apiKeyPurposes } from '../helpers/api-key-purposes'
import { ApiKeyRepository } from '../repositories'

const TOUCH_INTERVAL_MS = 5 * 60 * 1000

export interface Params extends BaseUseCaseParams {
    key: unknown
    purpose?: string
}

export interface Output extends ApiKeyHolder {
    id: string
    purpose: string
    resourceId?: string
    name: string
}

export class VerifyApiKeyUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly repository = new ApiKeyRepository(),
        private readonly userRepository = new UserRepository(),
        private readonly now = () => new Date(),
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { key, purpose = ApiKeyPurpose.API } = params
        const definition = apiKeyPurposes.resolve(purpose)
        if (!definition || typeof key !== 'string' || !key) this.reject()

        const scope = params.scope ?? Scope.system('an api key is verified before there is an actor')
        const found = await this.repository.findByHash(hashToken(key as string), scope)
        if (!found) this.reject()

        const now = this.now()
        const apiKey = ApiKey.fromJSON(found!)
        if (apiKey.revokedAt || apiKey.isExpired(now) || apiKey.purpose !== purpose) this.reject()

        const userId = String(apiKey.ownerId)
        const user = await this.userRepository.findById(userId, scope)
        if (!user || user.disabledAt) this.reject()

        const organizationId = apiKey.organizationId ? String(apiKey.organizationId) : undefined
        await definition!.assertAllowed?.({ userId, organizationId })

        const id = String(apiKey._id)
        if (!apiKey.lastUsedAt || now.getTime() - apiKey.lastUsedAt.getTime() >= TOUCH_INTERVAL_MS) await this.repository.touch(id, now, scope)

        return { id, userId, organizationId, purpose, resourceId: apiKey.resourceId, name: apiKey.name! }
    }

    private reject (): never {
        this.throwHttpError({ statusCode: HttpStatus.UNAUTHORIZED, errorMessage: ErrorMessage.INVALID_TOKEN })
    }
}
