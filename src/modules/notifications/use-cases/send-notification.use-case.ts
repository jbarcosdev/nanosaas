import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { UserRepository } from '@modules/users/repositories'
import { NotificationChannel } from '../helpers/notification-catalog'
import { NotificationDispatcher, SendNotificationPayload } from '../helpers/notification-dispatcher'
import { NotificationDeliveryResult } from '../helpers/notification-events'
import { NotificationProps } from '../entities'
import { NotificationRepository } from '../repositories'

export type { NotificationOverride, SendNotificationPayload } from '../helpers/notification-dispatcher'

export interface Params extends BaseUseCaseParams {
    payload?: SendNotificationPayload
}

export interface Output {
    notification?: NotificationProps
    deliveries: NotificationDeliveryResult[]
}

export class SendNotificationUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly repository = new NotificationRepository(),
        private readonly users = new UserRepository(),
        private readonly dispatcher = new NotificationDispatcher(),
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { payload, scope } = params
        if (!scope?.trusted) this.throwError403()

        const route = this.dispatcher.route(payload as SendNotificationPayload)
        const user = await this.users.findById(payload!.userId, scope)
        if (!user || user.disabledAt) return { deliveries: [] }

        const channels = this.dispatcher.channelsFor(route, user)
        const deliveries = await this.dispatcher.deliver(payload!, user, channels)
        if (!channels.includes(NotificationChannel.IN_APP)) return { deliveries }

        const notification = this.dispatcher.build(payload!, deliveries)
        await this.repository.create(notification, scope)
        await this.dispatcher.created(payload!, notification)

        return { notification: notification.toJSON(), deliveries }
    }
}
