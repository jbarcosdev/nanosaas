import { ObjectId } from 'mongodb'
import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { createShares, permissionOn, satisfies, Share, SHARE_PERMISSIONS, SHARE_TYPES, SharePermission, ShareType } from '@common/base/share'
import { MongoRepository, Scope } from '@common/db'
import { ErrorMessage, HttpStatus } from '@common/error'
import { GroupRepository } from '@modules/groups/repositories'
import { UserRepository } from '@modules/users/repositories'
import { ViewerResolver } from '../helpers/viewer'

export interface Params extends BaseUseCaseParams {
    repository: MongoRepository<any>
    recordId: string
    type: ShareType
    id: string
    permission: SharePermission
}

export type Output = Share[]

export const sharingScope = (): Scope => Scope.system('sharing: access is decided by the permission of the person on the record')

export class ShareRecordUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly viewers = new ViewerResolver(),
        private readonly users = new UserRepository(),
        private readonly groups = new GroupRepository(),
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { repository, recordId, type, id, permission, actor } = params
        if (!actor?.userId) this.throwError401()
        if (!SHARE_TYPES.includes(type) || !SHARE_PERMISSIONS.includes(permission) || !ObjectId.isValid(id)) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.INVALID_ENUM_VALUE })

        const viewer = await this.viewers.resolve(actor.userId)
        const record = await repository.findOne({ where: { _id: repository.parseId(recordId) } as any, scope: sharingScope() })
        const mine = record ? permissionOn(record, viewer) : undefined
        if (!record || !mine) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })
        if (!satisfies(mine, SharePermission.MANAGE)) this.throwHttpError({ statusCode: HttpStatus.FORBIDDEN, errorMessage: ErrorMessage.FORBIDDEN, errorDetails: { required: [SharePermission.MANAGE] } })

        await this.assertGrantee(type, id, viewer)

        const current = createShares(record.sharedWith) ?? []
        if (type === ShareType.USER && String(record.ownerId) === id) return current

        const others = current.filter(share => !(share.type === type && share.id.toHexString() === id))
        const sharedWith = [...others, { type, id: new ObjectId(id), permission }]

        await repository.patchOne({ where: { _id: repository.parseId(recordId) } as any, set: { sharedWith } as any, scope: sharingScope() })

        return sharedWith
    }

    private async assertGrantee (type: ShareType, id: string, viewer: { organizationIds: string[] }): Promise<void> {
        if (type === ShareType.USER) {
            const user = await this.users._.findOne({ where: { _id: new ObjectId(id) } as any, select: { _id: 1 } as any, scope: sharingScope() })
            if (!user) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })

            return
        }

        if (type === ShareType.ORGANIZATION) {
            if (!viewer.organizationIds.includes(id)) this.throwHttpError({ statusCode: HttpStatus.FORBIDDEN, errorMessage: ErrorMessage.FORBIDDEN })

            return
        }

        const group = await this.groups.groups.findOne({ where: { _id: new ObjectId(id) } as any, scope: sharingScope() })
        if (!group) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })
        if (!viewer.organizationIds.includes(String(group.organizationId))) this.throwHttpError({ statusCode: HttpStatus.FORBIDDEN, errorMessage: ErrorMessage.FORBIDDEN })
    }
}
