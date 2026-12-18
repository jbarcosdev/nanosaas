import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { NotificationPreferenceView } from '../entities'
import { notificationTypes } from '../helpers/notification-catalog'
import { NotificationPreferenceRepository } from '../repositories'

export type Params = BaseUseCaseParams

export type Output = NotificationPreferenceView[]

export class GetNotificationPreferencesUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly repository = new NotificationPreferenceRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const stored = await this.repository.findByOwner(params.scope ?? Scope.self(params.actor))

        return notificationTypes.list().flatMap(type => notificationTypes.resolve(type)!.channels.map(channel => ({
            type,
            channel,
            enabled: stored.find(item => item.type === type && item.channel === channel)?.enabled !== false,
        })))
    }
}
