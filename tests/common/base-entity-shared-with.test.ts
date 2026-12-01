import { ObjectId } from 'mongodb'
import { BaseEntity } from '@common/base/base.entity'
import { SharePermission, ShareType } from '@common/base/share'

const USER = new ObjectId().toString()
const OTHER = new ObjectId().toString()

describe('BaseEntity sharedWith', () => {
    it('stores who it is shared with as a type and an ObjectId next to the permission', () => {
        const organization = new ObjectId().toString()
        const entity = new BaseEntity({ sharedWith: [{ type: ShareType.USER, id: OTHER, permission: SharePermission.WRITE }, { type: ShareType.ORGANIZATION, id: organization, permission: SharePermission.READ }] })

        expect(entity.sharedWith).toEqual([
            { type: ShareType.USER, id: new ObjectId(OTHER), permission: SharePermission.WRITE },
            { type: ShareType.ORGANIZATION, id: new ObjectId(organization), permission: SharePermission.READ },
        ])
        expect(entity.toJSON().sharedWith).toEqual(entity.sharedWith)
    })

    it('reads the old shape with a userId as a share with that person', () => {
        const entity = new BaseEntity({ sharedWith: [{ userId: OTHER, permission: SharePermission.WRITE }] })

        expect(entity.sharedWith).toEqual([{ type: ShareType.USER, id: new ObjectId(OTHER), permission: SharePermission.WRITE }])
    })

    it('has no sharedWith when nobody is listed', () => {
        expect(new BaseEntity({}).sharedWith).toBeUndefined()
        expect(new BaseEntity({ sharedWith: [] }).toJSON().sharedWith).toBeUndefined()
    })

    it('rejects an unknown permission and an invalid user id', () => {
        expect(() => new BaseEntity({ sharedWith: [{ userId: OTHER, permission: 'owner' as any }] })).toThrow('Invalid permission')
        expect(() => new BaseEntity({ sharedWith: [{ type: 'team' as any, id: OTHER, permission: SharePermission.READ }] })).toThrow('Invalid type')
        expect(() => new BaseEntity({ sharedWith: [{ userId: 'nope', permission: SharePermission.READ }] })).toThrow()
    })

    it('keeps one entry per user with the highest permission', () => {
        const entity = new BaseEntity({ sharedWith: [
            { userId: OTHER, permission: SharePermission.MANAGE },
            { userId: OTHER, permission: SharePermission.READ },
            { userId: USER, permission: SharePermission.READ },
        ] })

        expect(entity.sharedWith).toEqual([
            { type: ShareType.USER, id: new ObjectId(OTHER), permission: SharePermission.MANAGE },
            { type: ShareType.USER, id: new ObjectId(USER), permission: SharePermission.READ },
        ])
    })
})
