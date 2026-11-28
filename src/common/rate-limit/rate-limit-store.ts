export interface RateLimitRecord {
    count: number
    windowStart: number
    lockedUntil: number
}

export interface RateLimitStore {
    find (key: string): Promise<RateLimitRecord | undefined>
    save (key: string, record: RateLimitRecord, ttlSeconds: number): Promise<void>
    saveIfAbsent (key: string, ttlSeconds: number): Promise<boolean>
}
