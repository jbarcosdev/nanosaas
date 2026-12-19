import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { ErrorMessage, HttpError, HttpStatus } from '@common/error'
import { UserProps } from '@modules/users/entities'
import { UserRepository } from '@modules/users/repositories'
import { Notification, NotificationProps } from '../entities'
import { NotificationChannel } from '../helpers/notification-catalog'
import { NotificationDispatcher, SendNotificationPayload } from '../helpers/notification-dispatcher'
import { NotificationDeliveryResult } from '../helpers/notification-events'
import { NotificationRepository } from '../repositories'

const DEFAULT_CONCURRENCY = 10
const CHUNK_SIZE = 500
const STORE_FAILED = 'store_failed'

export interface Params extends BaseUseCaseParams {
    payloads?: SendNotificationPayload[]
    concurrency?: number
}

export interface SendNotificationResult {
    userId: string
    notification?: NotificationProps
    deliveries: NotificationDeliveryResult[]
    error?: string
}

export interface Output {
    results: SendNotificationResult[]
}

const chunksOf = <T>(items: T[], size: number): T[][] => Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size))

const errorOf = (error: unknown): string => error instanceof HttpError ? error.errorMessage : error instanceof Error ? error.message : String(error)

export class SendNotificationsUseCase extends BaseUseCase<Params, Output> {
    constructor (
        private readonly repository = new NotificationRepository(),
        private readonly users = new UserRepository(),
        private readonly dispatcher = new NotificationDispatcher(),
    ) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { payloads, scope, concurrency = DEFAULT_CONCURRENCY } = params
        if (!scope?.trusted) this.throwError403()
        if (!Array.isArray(payloads)) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.MISSING_FIELDS })

        const users = await this.loadUsers(payloads, scope)
        const results: SendNotificationResult[] = payloads.map(payload => ({ userId: String(payload?.userId ?? ''), deliveries: [] }))
        const pending: { index: number, notification: Notification }[] = []

        await this.runConcurrently(payloads.length, concurrency, async index => {
            const payload = payloads[index]

            try {
                const route = this.dispatcher.route(payload)
                const user = users.get(payload.userId)
                if (!user || user.disabledAt) return

                const channels = this.dispatcher.channelsFor(route, user)
                results[index].deliveries = await this.dispatcher.deliver(payload, user, channels)
                if (channels.includes(NotificationChannel.IN_APP)) pending.push({ index, notification: this.dispatcher.build(payload, results[index].deliveries) })
            } catch (error) {
                results[index].error = errorOf(error)
            }
        })

        for (const chunk of chunksOf(pending, CHUNK_SIZE)) await this.store(chunk, payloads, results, scope)

        return { results }
    }

    private async loadUsers (payloads: SendNotificationPayload[], scope: NonNullable<Params['scope']>): Promise<Map<string, UserProps>> {
        const ids = [...new Set(payloads.map(payload => payload?.userId).filter(Boolean).map(String))]
        const users = new Map<string, UserProps>()

        for (const chunk of chunksOf(ids, CHUNK_SIZE)) for (const user of await this.users.findByIds(chunk, scope)) users.set(String(user._id), user)

        return users
    }

    private async store (chunk: { index: number, notification: Notification }[], payloads: SendNotificationPayload[], results: SendNotificationResult[], scope: NonNullable<Params['scope']>): Promise<void> {
        try {
            await this.repository.createMany(chunk.map(item => item.notification), scope)
        } catch (error) {
            this.logger.warn({ error }, '[Notifications] Could not store a batch of notifications')
            for (const { index } of chunk) results[index].error = STORE_FAILED

            return
        }

        for (const { index, notification } of chunk) {
            results[index].notification = notification.toJSON()
            await this.dispatcher.created(payloads[index], notification)
        }
    }

    private async runConcurrently (total: number, concurrency: number, work: (index: number) => Promise<void>): Promise<void> {
        let next = 0
        const worker = async (): Promise<void> => {
            while (next < total) await work(next++)
        }

        await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, total)) }, worker))
    }
}
