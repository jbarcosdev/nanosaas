import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { createShares, permissionOn, Share } from '@common/base/share'
import { MongoRepository } from '@common/db'
import { ErrorMessage, HttpStatus } from '@common/error'
import { ViewerResolver } from '../helpers/viewer'
import { sharingScope } from './share-record.use-case'

export interface Params extends BaseUseCaseParams {
    repository: MongoRepository<any>
    recordId: string
}

export type Output = Share[]

export class ListSharesUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly viewers = new ViewerResolver()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { repository, recordId, actor } = params
        if (!actor?.userId) this.throwError401()

        const viewer = await this.viewers.resolve(actor.userId)
        const record = await repository.findOne({ where: { _id: repository.parseId(recordId) } as any, scope: sharingScope() })
        if (!record || !permissionOn(record, viewer)) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })

        return createShares(record.sharedWith) ?? []
    }
}
