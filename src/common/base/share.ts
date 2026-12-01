import { ObjectId } from 'mongodb'

export enum SharePermission {
    READ = 'read',
    WRITE = 'write',
    MANAGE = 'manage',
}

export enum ShareType {
    USER = 'user',
    GROUP = 'group',
    ORGANIZATION = 'organization',
}

export const SHARE_PERMISSIONS: SharePermission[] = Object.values(SharePermission)

export const SHARE_TYPES: ShareType[] = Object.values(ShareType)

export interface ShareProps {
    type?: ShareType
    id?: string | ObjectId
    userId?: string | ObjectId
    permission: SharePermission
}

export interface Share {
    type: ShareType
    id: ObjectId
    permission: SharePermission
}

export interface Viewer {
    userId: string
    groupIds: string[]
    organizationIds: string[]
}

export const satisfies = (have: SharePermission | undefined, need: SharePermission): boolean => have !== undefined && SHARE_PERMISSIONS.indexOf(have) >= SHARE_PERMISSIONS.indexOf(need)

const keyOf = (share: Pick<Share, 'type' | 'id'>): string => `${share.type}:${share.id.toString()}`

const toId = (value: string | ObjectId): ObjectId => value instanceof ObjectId ? value : new ObjectId(value)

export const createShares = (props?: ShareProps[]): Share[] | undefined => {
    if (!props?.length) return undefined

    const byGrantee = new Map<string, Share>()
    for (const item of props) {
        const type = item.type ?? ShareType.USER
        const raw = item.id ?? item.userId
        if (!SHARE_PERMISSIONS.includes(item.permission)) throw new Error(`Share: Invalid permission: ${item.permission}`)
        if (!SHARE_TYPES.includes(type)) throw new Error(`Share: Invalid type: ${type}`)
        if (!raw) throw new Error('Share: id is required')

        const share: Share = { type, id: toId(raw), permission: item.permission }
        const current = byGrantee.get(keyOf(share))
        if (!current || satisfies(share.permission, current.permission)) byGrantee.set(keyOf(share), share)
    }

    return [...byGrantee.values()]
}

export const permissionOn = (record: { ownerId?: unknown, sharedWith?: ShareProps[] }, viewer: Viewer): SharePermission | undefined => {
    if (record.ownerId && String(record.ownerId) === viewer.userId) return SharePermission.MANAGE

    let best: SharePermission | undefined
    for (const share of record.sharedWith ?? []) {
        const type = share.type ?? ShareType.USER
        const id = String(share.id ?? share.userId)
        const applies = (type === ShareType.USER && id === viewer.userId)
            || (type === ShareType.GROUP && viewer.groupIds.includes(id))
            || (type === ShareType.ORGANIZATION && viewer.organizationIds.includes(id))

        if (applies && (best === undefined || satisfies(share.permission, best))) best = share.permission
    }

    return best
}

export const accessFilter = (viewer: Viewer, need: SharePermission, ownerField = 'ownerId'): Record<string, unknown> => {
    const allowed = SHARE_PERMISSIONS.filter(permission => satisfies(permission, need))
    const idsOf = (ids: string[]) => ids.map(id => new ObjectId(id))

    return {
        $or: [
            { [ownerField]: new ObjectId(viewer.userId) },
            {
                sharedWith: {
                    $elemMatch: {
                        permission: { $in: allowed },
                        $or: [
                            { type: ShareType.USER, id: new ObjectId(viewer.userId) },
                            ...(viewer.groupIds.length ? [{ type: ShareType.GROUP, id: { $in: idsOf(viewer.groupIds) } }] : []),
                            ...(viewer.organizationIds.length ? [{ type: ShareType.ORGANIZATION, id: { $in: idsOf(viewer.organizationIds) } }] : []),
                        ],
                    },
                },
            },
        ],
    }
}
