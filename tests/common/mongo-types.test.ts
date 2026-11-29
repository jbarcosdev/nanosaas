import { ObjectId as DriverObjectId } from 'mongodb'
import { ObjectId } from '@common/db'

describe('the MongoDB types of nanosaas/db', () => {
    it('exports the ObjectId of the driver that the repositories use, so an app needs no copy of its own', () => {
        expect(ObjectId).toBe(DriverObjectId)
        expect(new ObjectId().toHexString()).toHaveLength(24)
    })
})
