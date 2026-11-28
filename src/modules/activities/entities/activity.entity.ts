import { BaseEntity, BaseEntityProps } from '@common/base/base.entity'
import { RequestContextProps } from '@common/base/request-context'
import { HttpError } from '@common/error'
import { applyExtensions, extensionsToJSON } from '@common/base/extension-registry'
import { activityExtensions } from '../helpers/activity-extensions'
import { activityTypes } from '../helpers/activity-catalog'
import { ErrorMessage, HttpStatus } from '@common/error'

export interface ActivityExtensionProps {}

export interface ActivityExtensionValues {}

export interface ActivityProps extends BaseEntityProps, ActivityExtensionProps {
    type?: string
    pageUrl?: string
    isAnonymous?: boolean
    context?: RequestContextProps
    properties?: Record<string, unknown>
    expiresAt?: string | Date
}

export interface Activity extends ActivityExtensionValues {}

export class Activity extends BaseEntity {
    constructor (
        props: ActivityProps,
        public type?: string,
        public pageUrl?: string,
        public isAnonymous?: boolean,
        public context?: RequestContextProps,
        public properties?: Record<string, unknown>,
        public expiresAt?: Date,
    ) {
        super(props)
    }

    static fromJSON (json: ActivityProps): Activity {
        const type = BaseEntity.toText(json.type)
        if (type && !activityTypes.has(type)) throw new HttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.INVALID_ACTIVITY_TYPE, errorDetails: { value: type } })

        const activity = new Activity(json, type, BaseEntity.toText(json.pageUrl), json.isAnonymous, json.context, json.properties, BaseEntity.toDate(json.expiresAt))
        applyExtensions(activity, json, activityExtensions)

        return activity
    }

    toJSON (): ActivityProps {
        return {
            ...extensionsToJSON(this, activityExtensions),
            ...super.toJSON(),
            type: this.type,
            pageUrl: this.pageUrl,
            isAnonymous: this.isAnonymous,
            context: this.context,
            properties: this.properties,
            expiresAt: this.expiresAt,
        }
    }
}
