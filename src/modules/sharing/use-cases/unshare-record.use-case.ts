import { ObjectId } from 'mongodb'
import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { createShares, permissionOn, satisfies, Share, SharePermission, ShareType } from '@common/base/share'
import { MongoRepository } from '@common/db'
import { ErrorMessage, HttpStatus } from '@common/error'
import { ViewerResolver } from '../helpers/viewer'
import { sharingScope } from './share-record.use-case'

export interface Params extends BaseUseCaseParams {
    repository: MongoRepository<any>
    recordId: string
    type: ShareType
    id: string
}

export type Output = Share[]

export class UnshareRecordUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly viewers = new ViewerResolver()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { repository, recordId, type, id, actor } = params
        if (!actor?.userId) this.throwError401()

        const viewer = await this.viewers.resolve(actor.userId)
        const record = await repository.findOne({ where: { _id: repository.parseId(recordId) } as any, scope: sharingScope() })
        const mine = record ? permissionOn(record, viewer) : undefined
        const own = type === ShareType.USER && id === actor.userId
        if (!record || !mine) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })
        if (!own && !satisfies(mine, SharePermission.MANAGE)) this.throwHttpError({ statusCode: HttpStatus.FORBIDDEN, errorMessage: ErrorMessage.FORBIDDEN, errorDetails: { required: [SharePermission.MANAGE] } })

        const sharedWith = (createShares(record.sharedWith) ?? []).filter(share => !(share.type === type && share.id.equals(new ObjectId(id))))

        await repository.patchOne({ where: { _id: repository.parseId(recordId) } as any, set: { sharedWith } as any, scope: sharingScope() })

        return sharedWith
    }
}
