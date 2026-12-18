import { getCollectionPrefix } from '../config'

export enum Collection {
    ACTIVITIES = 'activities',
    API_KEYS = 'api_keys',
    BILLING_ACCOUNTS = 'billing_accounts',
    BILLING_TRANSACTIONS = 'billing_transactions',
    GROUP_MEMBERSHIPS = 'group_memberships',
    GROUPS = 'groups',
    INTEGRATIONS = 'integrations',
    INVITATIONS = 'invitations',
    MEMBERSHIPS = 'memberships',
    NOTIFICATION_PREFERENCES = 'notification_preferences',
    NOTIFICATIONS = 'notifications',
    OAUTH_STATES = 'oauth_states',
    ORGANIZATIONS = 'organizations',
    RATE_LIMITS = 'rate_limits',
    REFRESH_TOKENS = 'refresh_tokens',
    REVOKED_TOKENS = 'revoked_tokens',
    SUBSCRIPTIONS = 'subscriptions',
    USERS = 'users',
    VERIFICATIONS = 'verifications',
}

const STANDARD_NAMES = new Set<string>(Object.values(Collection))

export const collectionName = (name: string): string => STANDARD_NAMES.has(name) ? `${getCollectionPrefix()}${name}` : name
