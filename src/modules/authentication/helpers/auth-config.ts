import { getAccessTokenTtlSeconds, getRefreshTokenMaxAgeDays, getRefreshTokenTtlDays } from '@common/config'

const ADMIN_REFRESH_TOKEN_TTL_DAYS = 7
const ADMIN_REFRESH_TOKEN_MAX_AGE_DAYS = 7

export const authConfig = {
    get accessTokenTtlSeconds (): number {
        return getAccessTokenTtlSeconds()
    },
    get refreshTokenTtlDays (): number {
        return getRefreshTokenTtlDays()
    },
    get refreshTokenMaxAgeDays (): number {
        return getRefreshTokenMaxAgeDays()
    },
    get adminRefreshTokenTtlDays (): number {
        return Math.min(ADMIN_REFRESH_TOKEN_TTL_DAYS, getRefreshTokenTtlDays())
    },
    get adminRefreshTokenMaxAgeDays (): number {
        return Math.min(ADMIN_REFRESH_TOKEN_MAX_AGE_DAYS, getRefreshTokenMaxAgeDays())
    },
    refreshReuseGraceSeconds: 10,
    passwordResetTtl: '15m',
    minPasswordLength: 8,
}
