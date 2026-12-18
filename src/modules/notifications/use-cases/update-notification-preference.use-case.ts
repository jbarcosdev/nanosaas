import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { ErrorMessage, HttpStatus } from '@common/error'
import { NotificationPreference, NotificationPreferenceView } from '../entities'
import { notificationTypes } from '../helpers/notification-catalog'
import { NotificationPreferenceRepository } from '../repositories'

export interface Params extends BaseUseCaseParams {
    payload?: { type: string, channel: string, enabled: boolean }
}

export type Output = NotificationPreferenceView

export class UpdateNotificationPreferenceUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly repository = new NotificationPreferenceRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { payload } = params
        if (!payload?.type || !payload.channel || typeof payload.enabled !== 'boolean') this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.MISSING_FIELDS })

        const definition = notificationTypes.resolve(payload.type)
        if (!definition) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.INVALID_NOTIFICATION_TYPE, errorDetails: { value: payload.type } })

        const preference = NotificationPreference.fromJSON(payload)
        if (!definition.channels.includes(preference.channel!)) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.INVALID_NOTIFICATION_CHANNEL, errorDetails: { value: payload.channel } })

        await this.repository.save(preference, params.scope ?? Scope.self(params.actor))

        return { type: payload.type, channel: preference.channel!, enabled: payload.enabled }
    }
}
