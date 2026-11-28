import { getMembershipCacheTtlSeconds } from '@common/config'
import { MembershipProps } from '../entities'

const MILLISECONDS_IN_SECOND = 1000

const ANY_ORGANIZATION = '*'

export interface MembershipStore {
    get (userId: string, organizationId?: string): Promise<MembershipProps | undefined>
    set (userId: string, organizationId: string | undefined, membership: MembershipProps): Promise<void>
    invalidateUser (userId: string): Promise<void>
    invalidateOrganization (organizationId: string): Promise<void>
    clear (): Promise<void>
}

interface Entry {
    membership: MembershipProps
    expiresAt: number
}

export class MembershipCache implements MembershipStore {
    private readonly entries = new Map<string, Entry>()

    constructor (private readonly now = () => Date.now()) {}

    private key (userId: string, organizationId?: string): string {
        return `${userId}|${organizationId ?? ANY_ORGANIZATION}`
    }

    async get (userId: string, organizationId?: string): Promise<MembershipProps | undefined> {
        const key = this.key(userId, organizationId)
        const entry = this.entries.get(key)
        if (!entry) return undefined

        if (entry.expiresAt <= this.now()) {
            this.entries.delete(key)

            return undefined
        }

        return entry.membership
    }

    async set (userId: string, organizationId: string | undefined, membership: MembershipProps): Promise<void> {
        const ttl = getMembershipCacheTtlSeconds()
        if (ttl <= 0) return

        this.entries.set(this.key(userId, organizationId), { membership, expiresAt: this.now() + ttl * MILLISECONDS_IN_SECOND })
    }

    async invalidateUser (userId: string): Promise<void> {
        for (const key of [...this.entries.keys()]) if (key.startsWith(`${userId}|`)) this.entries.delete(key)
    }

    async invalidateOrganization (organizationId: string): Promise<void> {
        for (const [key, entry] of [...this.entries.entries()]) if (String(entry.membership.organizationId) === organizationId) this.entries.delete(key)
    }

    async clear (): Promise<void> {
        this.entries.clear()
    }
}

export const membershipCache = new MembershipCache()

let store: MembershipStore = membershipCache

export function setMembershipStore (replacement?: MembershipStore): void {
    store = replacement ?? membershipCache
}

export const getMembershipStore = (): MembershipStore => store
