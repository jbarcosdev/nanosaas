import { createHash } from 'node:crypto'
import { logger } from '../logger'
import { MongoRateLimitStore } from './mongo-rate-limit-store'
import { RateLimitStore } from './rate-limit-store'

export interface RateLimitRule {
    max: number
    windowSeconds: number
    lockSeconds: number
}

export enum RateLimitScope {
    CHANGE_PASSWORD_ACCOUNT = 'change_password:account',
    LOGIN_ACCOUNT = 'login:account',
    LOGIN_IP = 'login:ip',
    RECOVER_ACCOUNT = 'recover:account',
    RECOVER_IP = 'recover:ip',
    REGISTER_IP = 'register:ip',
}

export const defaultRateLimitRules: Record<RateLimitScope, RateLimitRule> = {
    [RateLimitScope.CHANGE_PASSWORD_ACCOUNT]: { max: 5, windowSeconds: 15 * 60, lockSeconds: 15 * 60 },
    [RateLimitScope.LOGIN_ACCOUNT]: { max: 5, windowSeconds: 15 * 60, lockSeconds: 15 * 60 },
    [RateLimitScope.LOGIN_IP]: { max: 20, windowSeconds: 15 * 60, lockSeconds: 15 * 60 },
    [RateLimitScope.RECOVER_ACCOUNT]: { max: 3, windowSeconds: 60 * 60, lockSeconds: 60 * 60 },
    [RateLimitScope.RECOVER_IP]: { max: 10, windowSeconds: 60 * 60, lockSeconds: 60 * 60 },
    [RateLimitScope.REGISTER_IP]: { max: 10, windowSeconds: 60 * 60, lockSeconds: 60 * 60 },
}

export const rateLimitKey = (scope: string, value: string): string =>
    `rl:${scope}:${createHash('sha256').update(value.trim().toLowerCase()).digest('hex').slice(0, 32)}`

export class RateLimiter {
    constructor (
        private readonly store: RateLimitStore = new MongoRateLimitStore(),
        private readonly now = () => Date.now(),
    ) {}

    async lockedFor (key: string): Promise<number> {
        try {
            const record = await this.store.find(key)
            const remaining = Math.ceil(((record?.lockedUntil ?? 0) - this.now()) / 1000)

            return remaining > 0 ? remaining : 0
        } catch (error) {
            logger.warn({ error }, '[Rate Limiter] Could not read the counter')
            return 0
        }
    }

    async hit (key: string, rule: RateLimitRule): Promise<number> {
        try {
            const now = this.now()
            const record = await this.store.find(key)
            const expired = !record
                || now - record.windowStart >= rule.windowSeconds * 1000
                || (record.lockedUntil > 0 && record.lockedUntil <= now)

            const count = expired ? 1 : record!.count + 1
            const windowStart = expired ? now : record!.windowStart
            const locked = count >= rule.max
            const lockedUntil = locked ? now + rule.lockSeconds * 1000 : 0

            await this.store.save(key, { count, windowStart, lockedUntil }, Math.max(rule.windowSeconds, rule.lockSeconds) + 60)

            return locked ? rule.lockSeconds : 0
        } catch (error) {
            logger.warn({ error }, '[Rate Limiter] Could not register the attempt')
            return 0
        }
    }

    async reset (key: string): Promise<void> {
        try {
            await this.store.save(key, { count: 0, windowStart: this.now(), lockedUntil: 0 }, 60)
        } catch (error) {
            logger.warn({ error }, '[Rate Limiter] Could not reset the counter')
        }
    }

    async once (key: string, ttlSeconds: number): Promise<boolean> {
        try {
            return await this.store.saveIfAbsent(key, ttlSeconds)
        } catch (error) {
            logger.warn({ error }, '[Rate Limiter] Could not register the alert')
            return false
        }
    }
}
