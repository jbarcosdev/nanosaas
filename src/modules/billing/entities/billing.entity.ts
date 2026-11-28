import { ObjectId } from 'mongodb'
import { BaseEntity, BaseEntityProps } from '@common/base/base.entity'
import { applyExtensions, extensionsToJSON } from '@common/base/extension-registry'
import { ErrorMessage, HttpError, HttpStatus } from '@common/error'
import { billingAccountExtensions, subscriptionExtensions } from '../helpers/billing-extensions'

export enum BillingPlatform {
    APPLE = 'apple',
    GOOGLE = 'google',
    POLAR = 'polar',
}

export class BillingPlatformCatalog {
    private readonly platforms = new Set<string>(Object.values(BillingPlatform))

    register (...platforms: string[]): void {
        for (const platform of platforms) this.platforms.add(platform)
    }

    has (platform: string): boolean {
        return this.platforms.has(platform)
    }

    toValue (platform?: string): string | undefined {
        if (platform === undefined || platform === null) return undefined
        if (!this.has(platform)) throw new HttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.INVALID_BILLING_PLATFORM, errorDetails: { value: platform } })

        return platform
    }
}

export const billingPlatforms = new BillingPlatformCatalog()

export enum BillingAccountStatus {
    ACTIVE = 'active',
    CLOSED = 'closed',
}

export enum SubscriptionStatus {
    ACTIVE = 'active',
    TRIALING = 'trialing',
    PAST_DUE = 'past_due',
    INCOMPLETE = 'incomplete',
    UNPAID = 'unpaid',
    PAUSED = 'paused',
    CANCELED = 'canceled',
    EXPIRED = 'expired',
}

export const ENTITLED_STATUSES: SubscriptionStatus[] = [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING, SubscriptionStatus.PAST_DUE]

export enum BillingTransactionType {
    PURCHASE = 'purchase',
    RENEWAL = 'renewal',
    REFUND = 'refund',
    REVOCATION = 'revocation',
    REFUND_REVERSAL = 'refund_reversal',
}

export enum BillingTransactionVia {
    WEBHOOK = 'webhook',
    VERIFICATION = 'verification',
    BACKFILL = 'backfill',
}

export enum BillingEventType {
    SUBSCRIPTION_CHANGED = 'billing.subscription_changed',
}

export enum SubscriptionEndedReason {
    EXPIRED = 'expired',
    REFUNDED = 'refunded',
    REVOKED = 'revoked',
}

export interface BillingAccountExtensionProps {}

export interface BillingAccountExtensionValues {}

export interface SubscriptionExtensionProps {}

export interface SubscriptionExtensionValues {}

export const ORGANIZATION_ACCOUNT_KEY = 'organization'

export interface BillingResource {
    type: string
    id: string
}

export const accountKeyOf = (resource?: BillingResource): string => resource ? `${resource.type}:${resource.id}` : ORGANIZATION_ACCOUNT_KEY

export interface BillingAccountProps extends BaseEntityProps, BillingAccountExtensionProps {
    billingId?: string
    scopeKey?: string
    resourceType?: string
    resourceId?: string
    status?: BillingAccountStatus
    closedAt?: string | Date
    closedReason?: string
    properties?: Record<string, unknown>
}

export interface BillingAccount extends BillingAccountExtensionValues {}

export class BillingAccount extends BaseEntity {
    constructor (
        props: BillingAccountProps,
        public billingId?: string,
        public status?: BillingAccountStatus,
        public closedAt?: Date,
        public closedReason?: string,
        public properties?: Record<string, unknown>,
        public scopeKey?: string,
        public resourceType?: string,
        public resourceId?: string,
    ) {
        super(props)
    }

    static fromJSON (json: BillingAccountProps): BillingAccount {
        const account = new BillingAccount(
            json,
            BaseEntity.toText(json.billingId),
            BaseEntity.toEnum(BillingAccountStatus, json.status, ErrorMessage.INVALID_BILLING_ACCOUNT_STATUS),
            BaseEntity.toDate(json.closedAt),
            BaseEntity.toText(json.closedReason),
            json.properties ? { ...json.properties } : undefined,
            BaseEntity.toText(json.scopeKey),
            BaseEntity.toText(json.resourceType),
            BaseEntity.toText(json.resourceId),
        )
        applyExtensions(account, json, billingAccountExtensions)

        return account
    }

    toJSON (): BillingAccountProps {
        return { ...extensionsToJSON(this, billingAccountExtensions), ...super.toJSON(), billingId: this.billingId, status: this.status, closedAt: this.closedAt, closedReason: this.closedReason, properties: this.properties, scopeKey: this.scopeKey, resourceType: this.resourceType, resourceId: this.resourceId }
    }
}

export interface SubscriptionProps extends BaseEntityProps, SubscriptionExtensionProps {
    status?: SubscriptionStatus
    productId?: string
    externalId?: string
    expiresAt?: string | Date
    platform?: string
    billingId?: string
    price?: number
    currency?: string
    priceUsd?: number
    environment?: string
    autoRenew?: boolean
    canceledAt?: string | Date
    endedReason?: SubscriptionEndedReason
    lastNotificationAt?: string | Date
    familyShared?: boolean
    properties?: Record<string, unknown>
}

export interface Subscription extends SubscriptionExtensionValues {}

export class Subscription extends BaseEntity {
    constructor (
        props: SubscriptionProps,
        public status?: SubscriptionStatus,
        public productId?: string,
        public externalId?: string,
        public expiresAt?: Date,
        public platform?: string,
        public billingId?: string,
        public price?: number,
        public currency?: string,
        public priceUsd?: number,
        public environment?: string,
        public autoRenew?: boolean,
        public canceledAt?: Date,
        public endedReason?: SubscriptionEndedReason,
        public lastNotificationAt?: Date,
        public familyShared?: boolean,
        public properties?: Record<string, unknown>,
    ) {
        super(props)
    }

    static fromJSON (json: SubscriptionProps): Subscription {
        const subscription = new Subscription(
            json,
            BaseEntity.toEnum(SubscriptionStatus, json.status, ErrorMessage.INVALID_SUBSCRIPTION_STATUS),
            BaseEntity.toText(json.productId),
            BaseEntity.toText(json.externalId),
            BaseEntity.toDate(json.expiresAt),
            billingPlatforms.toValue(json.platform),
            BaseEntity.toText(json.billingId),
            BaseEntity.toNumber(json.price),
            BaseEntity.toText(json.currency)?.toUpperCase(),
            BaseEntity.toNumber(json.priceUsd),
            BaseEntity.toText(json.environment),
            json.autoRenew,
            BaseEntity.toDate(json.canceledAt),
            BaseEntity.toEnum(SubscriptionEndedReason, json.endedReason, ErrorMessage.INVALID_SUBSCRIPTION_ENDED_REASON),
            BaseEntity.toDate(json.lastNotificationAt),
            json.familyShared,
            json.properties ? { ...json.properties } : undefined,
        )
        applyExtensions(subscription, json, subscriptionExtensions)

        return subscription
    }

    toJSON (): SubscriptionProps {
        return {
            ...extensionsToJSON(this, subscriptionExtensions),
            ...super.toJSON(),
            status: this.status,
            productId: this.productId,
            externalId: this.externalId,
            expiresAt: this.expiresAt,
            platform: this.platform,
            billingId: this.billingId,
            price: this.price,
            currency: this.currency,
            priceUsd: this.priceUsd,
            environment: this.environment,
            autoRenew: this.autoRenew,
            canceledAt: this.canceledAt,
            endedReason: this.endedReason,
            lastNotificationAt: this.lastNotificationAt,
            familyShared: this.familyShared,
            properties: this.properties,
        }
    }
}

export interface BillingTransactionSource {
    eventId?: string | ObjectId
    via?: BillingTransactionVia
}

export interface BillingTransactionProps extends BaseEntityProps {
    billingId?: string
    platform?: string
    type?: BillingTransactionType
    externalId?: string
    subscriptionExternalId?: string
    subscriptionId?: string | ObjectId
    productId?: string
    amount?: number
    currency?: string
    amountUsd?: number
    occurredAt?: string | Date
    periodStart?: string | Date
    periodEnd?: string | Date
    environment?: string
    offerType?: string
    country?: string
    reason?: string
    source?: BillingTransactionSource
}

export class BillingTransaction extends BaseEntity {
    constructor (
        props: BillingTransactionProps,
        public billingId?: string,
        public platform?: string,
        public type?: BillingTransactionType,
        public externalId?: string,
        public subscriptionExternalId?: string,
        public subscriptionId?: ObjectId,
        public productId?: string,
        public amount?: number,
        public currency?: string,
        public amountUsd?: number,
        public occurredAt?: Date,
        public periodStart?: Date,
        public periodEnd?: Date,
        public environment?: string,
        public offerType?: string,
        public country?: string,
        public reason?: string,
        public source?: { eventId?: ObjectId, via?: BillingTransactionVia },
    ) {
        super(props)
    }

    static fromJSON (json: BillingTransactionProps): BillingTransaction {
        const message = ErrorMessage.INVALID_BILLING_TRANSACTION_VALUE

        return new BillingTransaction(
            json,
            BaseEntity.toText(json.billingId),
            billingPlatforms.toValue(json.platform),
            BaseEntity.toEnum(BillingTransactionType, json.type, message),
            BaseEntity.toText(json.externalId),
            BaseEntity.toText(json.subscriptionExternalId),
            BaseEntity.toObjectId(json.subscriptionId),
            BaseEntity.toText(json.productId),
            BaseEntity.toNumber(json.amount),
            BaseEntity.toText(json.currency)?.toUpperCase(),
            BaseEntity.toNumber(json.amountUsd),
            BaseEntity.toDate(json.occurredAt),
            BaseEntity.toDate(json.periodStart),
            BaseEntity.toDate(json.periodEnd),
            BaseEntity.toText(json.environment),
            BaseEntity.toText(json.offerType),
            BaseEntity.toText(json.country),
            BaseEntity.toText(json.reason),
            json.source && { eventId: BaseEntity.toObjectId(json.source.eventId), via: json.source.via },
        )
    }

    toJSON (): BillingTransactionProps {
        return {
            ...super.toJSON(),
            billingId: this.billingId,
            platform: this.platform,
            type: this.type,
            externalId: this.externalId,
            subscriptionExternalId: this.subscriptionExternalId,
            subscriptionId: this.subscriptionId,
            productId: this.productId,
            amount: this.amount,
            currency: this.currency,
            amountUsd: this.amountUsd,
            occurredAt: this.occurredAt,
            periodStart: this.periodStart,
            periodEnd: this.periodEnd,
            environment: this.environment,
            offerType: this.offerType,
            country: this.country,
            reason: this.reason,
            source: this.source,
        }
    }
}
