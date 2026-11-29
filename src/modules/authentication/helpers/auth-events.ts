export enum AuthEventType {
    USER_REGISTERED = 'auth.user_registered',
    LOGIN_SUCCEEDED = 'auth.login_succeeded',
    LOGIN_FAILED = 'auth.login_failed',
    PASSWORD_CHANGED = 'auth.password_changed',
    PASSWORD_CHANGE_FAILED = 'auth.password_change_failed',
    PASSWORD_RECOVERY_REQUESTED = 'auth.password_recovery_requested',
    PASSWORD_RECOVERY_FAILED = 'auth.password_recovery_failed',
}

export interface AuthEventPayload {
    userId?: string
    email?: string
    userFound?: boolean
    locked?: boolean
    ipAddress?: string
    provider?: string
}
