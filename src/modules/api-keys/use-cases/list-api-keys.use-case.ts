import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { ApiKey, ApiKeyView } from '../entities'
import { ApiKeyRepository } from '../repositories'

export interface Params extends BaseUseCaseParams {
    purpose?: string
    resourceId?: string
}

export type Output = ApiKeyView[]

export class ListApiKeysUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly repository = new ApiKeyRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { actor, purpose, resourceId } = params

        const found = await this.repository.findActive({ purpose, resourceId }, params.scope ?? Scope.self(actor))

        return found.map(item => ApiKey.fromJSON(item).toView())
    }
}
