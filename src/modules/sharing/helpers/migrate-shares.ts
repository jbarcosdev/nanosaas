import { Db } from 'mongodb'
import { collectionName } from '@common/db/collection'

export async function migrateLegacyShares (db: Db, collections: string[]): Promise<number> {
    let modified = 0

    for (const collection of collections) {
        const result = await db.collection(collectionName(collection)).updateMany(
            { 'sharedWith.userId': { $exists: true } },
            [{
                $set: {
                    sharedWith: {
                        $map: {
                            input: '$sharedWith',
                            as: 'share',
                            in: { $cond: [{ $ifNull: ['$$share.userId', false] }, { type: 'user', id: '$$share.userId', permission: '$$share.permission' }, '$$share'] },
                        },
                    },
                },
            }],
        )

        modified += result.modifiedCount
    }

    return modified
}
