import { RateLimiter, rateLimitKey } from '@common/rate-limit/rate-limiter'
import { RateLimitRecord, RateLimitStore } from '@common/rate-limit/rate-limit-store'

class MemoryStore implements RateLimitStore {
    records = new Map<string, RateLimitRecord>()

    async find (key: string) { return this.records.get(key) }
    async save (key: string, record: RateLimitRecord) { this.records.set(key, record) }
    async saveIfAbsent (key: string) {
        if (this.records.has(key)) return false
        this.records.set(key, { count: 1, windowStart: 0, lockedUntil: 0 })
        return true
    }
}

const rule = { max: 3, windowSeconds: 60, lockSeconds: 120 }

describe('RateLimiter', () => {
    it('locks the key when the attempts reach the maximum and unlocks after the lock time', async () => {
        let now = 1_000_000
        const limiter = new RateLimiter(new MemoryStore(), () => now)
        const key = rateLimitKey('login:account', 'Ana@Mail.com')

        expect(await limiter.hit(key, rule)).toBe(0)
        expect(await limiter.hit(key, rule)).toBe(0)
        expect(await limiter.hit(key, rule)).toBe(120)
        expect(await limiter.lockedFor(key)).toBe(120)

        now += 121_000
        expect(await limiter.lockedFor(key)).toBe(0)
    })

    it('normalizes the value of the key', () => {
        expect(rateLimitKey('a', ' Ana@Mail.com ')).toBe(rateLimitKey('a', 'ana@mail.com'))
    })

    it('registers an alert only once', async () => {
        const limiter = new RateLimiter(new MemoryStore())

        expect(await limiter.once('alert', 60)).toBe(true)
        expect(await limiter.once('alert', 60)).toBe(false)
    })

    it('forgets the attempts after a reset', async () => {
        const limiter = new RateLimiter(new MemoryStore())
        await limiter.hit('k', rule)
        await limiter.reset('k')

        expect(await limiter.hit('k', rule)).toBe(0)
        expect(await limiter.hit('k', rule)).toBe(0)
    })
})
