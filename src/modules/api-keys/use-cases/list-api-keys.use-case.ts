import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { ApiKey, ApiKeyStatus, ApiKeyView } from '../entities'
import { ApiKeyRepository } from '../repositories'

export interface Params extends BaseUseCaseParams {
    purpose?: string
    resourceId?: string
    statuses?: ApiKeyStatus[]
}

export type Output = ApiKeyView[]

export class ListApiKeysUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly repository = new ApiKeyRepository(),
        private readonly now = () => new Date(),
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { actor, purpose, resourceId, statuses } = params

        const found = await this.repository.findAll({ purpose, resourceId }, params.scope ?? Scope.self(actor))
        const now = this.now()
        const views = found.map(item => ApiKey.fromJSON(item).toView(now))

        return statuses?.length ? views.filter(view => statuses.includes(view.status)) : views
    }
}
