import { ObjectId } from 'mongodb'
import { BaseEntity } from '@common/base/base.entity'
import { SharePermission } from '@common/base/share'

const USER = new ObjectId().toString()
const OTHER = new ObjectId().toString()

describe('BaseEntity sharedWith', () => {
    it('stores the user as an ObjectId next to its permission', () => {
        const entity = new BaseEntity({ sharedWith: [{ userId: OTHER, permission: SharePermission.WRITE }] })

        expect(entity.sharedWith).toEqual([{ userId: new ObjectId(OTHER), permission: SharePermission.WRITE }])
        expect(entity.toJSON().sharedWith).toEqual([{ userId: new ObjectId(OTHER), permission: SharePermission.WRITE }])
    })

    it('has no sharedWith when nobody is listed', () => {
        expect(new BaseEntity({}).sharedWith).toBeUndefined()
        expect(new BaseEntity({ sharedWith: [] }).toJSON().sharedWith).toBeUndefined()
    })

    it('rejects an unknown permission and an invalid user id', () => {
        expect(() => new BaseEntity({ sharedWith: [{ userId: OTHER, permission: 'owner' as any }] })).toThrow('Invalid permission')
        expect(() => new BaseEntity({ sharedWith: [{ userId: 'nope', permission: SharePermission.READ }] })).toThrow()
    })

    it('keeps one entry per user with the highest permission', () => {
        const entity = new BaseEntity({ sharedWith: [
            { userId: OTHER, permission: SharePermission.MANAGE },
            { userId: OTHER, permission: SharePermission.READ },
            { userId: USER, permission: SharePermission.READ },
        ] })

        expect(entity.sharedWith).toEqual([
            { userId: new ObjectId(OTHER), permission: SharePermission.MANAGE },
            { userId: new ObjectId(USER), permission: SharePermission.READ },
        ])
    })
})
