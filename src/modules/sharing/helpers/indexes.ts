import { IndexSpec } from '@common/db'

export const sharingIndexes = (collection: string): IndexSpec => ({
    collection,
    indexes: [{ key: { 'sharedWith.id': 1, 'sharedWith.type': 1 }, sparse: true }],
})
