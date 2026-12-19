import { EventBus, eventBus } from '@common/events'
import { logger } from '@common/logger'
import { Scope } from '@common/db'
import { SendNotificationPayload } from './notification-dispatcher'
import { SendNotificationUseCase } from '../use-cases/send-notification.use-case'

export type NotificationBuilder<TPayload> = (payload: TPayload) => SendNotificationPayload | SendNotificationPayload[] | undefined | Promise<SendNotificationPayload | SendNotificationPayload[] | undefined>

export interface NotifyOnOptions<TPayload> {
    eventType: string
    build: NotificationBuilder<TPayload>
    events?: EventBus
}

const SCOPE_REASON = 'notifications: sent on behalf of an event'

export function notifyOn<TPayload = unknown> (options: NotifyOnOptions<TPayload>): void {
    const bus = options.events ?? eventBus
    const useCase = new SendNotificationUseCase()

    bus.subscribe<TPayload>(options.eventType, async event => {
        try {
            const built = await options.build(event.payload)
            const payloads = built ? (Array.isArray(built) ? built : [built]) : []

            for (const payload of payloads) await useCase.execute({ payload, scope: Scope.system(SCOPE_REASON) })
        } catch (error) {
            logger.warn({ error, eventType: options.eventType }, '[Notifications] Could not notify the event')
        }
    })
}
