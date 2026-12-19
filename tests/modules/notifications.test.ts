import { ObjectId } from 'mongodb'
import { configure, resetConfig } from '@common/config'
import { Scope } from '@common/db'
import { EventBus, eventBus } from '@common/events'
import { HttpStatus } from '@common/error'
import {
    NotificationChannel,
    NotificationDeliveryStatus,
    NotificationEventType,
    countUnreadNotifications,
    countUnseenNotifications,
    dismissNotification,
    getNotification,
    listNotifications,
    markNotificationsRead,
    markNotificationsSeen,
    notificationChannels,
    notificationConfig,
    notificationTypes,
    notifyOn,
    sendNotification,
    sendNotifications,
} from '@modules/notifications'
import { actorFor } from '../support/actors'
import { fakeMongo } from '../support/fake-mongo-client'

jest.mock('@common/utils/secret-manager', () => ({ secretManager: { get: (): string => '' } }))
jest.mock('@common/db', () => jest.requireActual('@common/db'))
jest.mock('@common/db/mongo-db.client', () => ({
    MongoClient: class {},
    getMongoDBClient: () => require('../support/fake-mongo-client').fakeMongo,
}))

const notifications = () => fakeMongo.collection('notifications')
const userId = new ObjectId()
const otherId = new ObjectId()
const actor = actorFor({ _id: userId })
const other = actorFor({ _id: otherId })
const system = () => Scope.system('test')

const catchError = async (promise: Promise<unknown>): Promise<any> => {
    try {
        await promise
    } catch (error) {
        return error
    }
}

const setPreferences = (notificationsPreferences: Record<string, unknown>) => { fakeMongo.collection('users').docs[0].preferences = { notifications: notificationsPreferences } }
const inAnHour = () => new Date(Date.now() + 60 * 60 * 1000)

const send = (payload: Record<string, unknown> = {}, id = userId) => sendNotification({ scope: system(), payload: { userId: String(id), type: 'results', title: 'Official results', ...payload } })

describe('notifications', () => {
    beforeEach(() => {
        fakeMongo.reset()
        eventBus.clear()
        resetConfig()
        configure({ appName: 'My App' })
        notificationChannels.clear()
        notificationConfig.retentionDays = undefined
        notificationTypes.register({ type: 'results', channels: [NotificationChannel.IN_APP, NotificationChannel.EMAIL] })
        fakeMongo.collection('users').docs.push(
            { _id: userId, email: 'ana@mail.com', preferences: { language: { isoCode: 'es' } }, deletedAt: null, archivedAt: null },
            { _id: otherId, email: 'luis@mail.com', deletedAt: null, archivedAt: null },
        )
    })

    it('stores the notification of the person and answers it', async () => {
        const { notification, deliveries } = await send({ url: '/results/1', data: { place: 1 } })

        expect(notification).toMatchObject({ type: 'results', title: 'Official results', url: '/results/1', data: { place: 1 } })
        expect(deliveries).toEqual([
            { channel: NotificationChannel.IN_APP, status: NotificationDeliveryStatus.SENT },
            { channel: NotificationChannel.EMAIL, status: NotificationDeliveryStatus.SKIPPED, reason: 'no_provider' },
        ])
        expect(String(notifications().docs[0].ownerId)).toBe(String(userId))
    })

    it('only lets a trusted scope send', async () => {
        const error = await catchError(sendNotification({ actor, payload: { userId: String(userId), type: 'results' } }))

        expect(error.statusCode).toBe(HttpStatus.FORBIDDEN)
        expect(notifications().docs).toHaveLength(0)
    })

    it('refuses a type that is not registered and a channel that does not exist', async () => {
        expect((await catchError(send({ type: 'unknown' }))).statusCode).toBe(HttpStatus.BAD_REQUEST)
        expect((await catchError(send({ channels: ['pigeon'] }))).statusCode).toBe(HttpStatus.BAD_REQUEST)
    })

    it('does nothing for a user that is missing or disabled', async () => {
        fakeMongo.collection('users').docs[1].disabledAt = new Date()

        expect((await send({}, otherId)).deliveries).toEqual([])
        expect((await send({}, new ObjectId())).deliveries).toEqual([])
        expect(notifications().docs).toHaveLength(0)
    })

    it('hands the message to the provider of each channel with the recipient', async () => {
        const email = { send: jest.fn().mockResolvedValue(undefined) }
        notificationChannels.register(NotificationChannel.EMAIL, email)

        const { deliveries } = await send({ body: 'You won' })

        expect(deliveries[1]).toEqual({ channel: NotificationChannel.EMAIL, status: NotificationDeliveryStatus.SENT })
        expect(email.send).toHaveBeenCalledWith({
            recipient: { userId: String(userId), email: 'ana@mail.com', language: 'es', properties: undefined },
            message: { type: 'results', title: 'Official results', body: 'You won', url: undefined, icon: undefined, actionLabel: undefined, data: undefined },
        })
    })

    it('sends only the requested channels', async () => {
        const email = { send: jest.fn() }
        notificationChannels.register(NotificationChannel.EMAIL, email)

        const { deliveries } = await send({ channels: [NotificationChannel.IN_APP] })

        expect(deliveries.map(item => item.channel)).toEqual([NotificationChannel.IN_APP])
        expect(email.send).not.toHaveBeenCalled()
    })

    it('reports a failing provider as an event and keeps the rest', async () => {
        const failed: unknown[] = []
        eventBus.subscribe(NotificationEventType.DELIVERY_FAILED, async event => { failed.push(event.payload) })
        notificationChannels.register(NotificationChannel.EMAIL, { send: jest.fn().mockRejectedValue(new Error('smtp down')) })

        const { notification, deliveries } = await send()

        expect(notification).toBeDefined()
        expect(deliveries[1]).toEqual({ channel: NotificationChannel.EMAIL, status: NotificationDeliveryStatus.FAILED, reason: 'smtp down' })
        expect(failed).toEqual([{ userId: String(userId), type: 'results', channel: NotificationChannel.EMAIL, error: 'smtp down' }])
    })

    it('leaves the email out when the account turns it off and sends it again when it does not', async () => {
        const email = { send: jest.fn() }
        notificationChannels.register(NotificationChannel.EMAIL, email)

        setPreferences({ channels: { email: { enabled: false } } })
        expect((await send()).deliveries.map(item => item.channel)).toEqual([NotificationChannel.IN_APP])
        expect(email.send).not.toHaveBeenCalled()

        setPreferences({})
        expect((await send()).deliveries.map(item => item.channel)).toEqual([NotificationChannel.IN_APP, NotificationChannel.EMAIL])
        expect(email.send).toHaveBeenCalledTimes(1)
    })

    it('turns off any channel with the preferences of the account, but never the inbox', async () => {
        notificationTypes.register({ type: 'alert', channels: [NotificationChannel.IN_APP, NotificationChannel.SMS, NotificationChannel.WHATSAPP] })
        const sms = { send: jest.fn() }
        const whatsapp = { send: jest.fn() }
        notificationChannels.register(NotificationChannel.SMS, sms)
        notificationChannels.register(NotificationChannel.WHATSAPP, whatsapp)

        setPreferences({ channels: { in_app: { enabled: false }, sms: { enabled: false }, whatsapp: { enabled: true } } })
        const { notification } = await send({ type: 'alert' })

        expect(notification).toBeDefined()
        expect(sms.send).not.toHaveBeenCalled()
        expect(whatsapp.send).toHaveBeenCalledTimes(1)
    })

    it('registers a channel of the product, hands it the properties of the person and refuses unknown ones', async () => {
        const telegram = { send: jest.fn().mockResolvedValue(undefined) }
        notificationChannels.register('telegram', telegram)
        notificationTypes.register({ type: 'mention', channels: [NotificationChannel.IN_APP, 'telegram'] })
        fakeMongo.collection('users').docs[0].properties = { telegramChatId: '42' }

        const { deliveries } = await send({ type: 'mention', body: 'Luis mentioned you' })

        expect(deliveries).toEqual([
            { channel: NotificationChannel.IN_APP, status: NotificationDeliveryStatus.SENT },
            { channel: 'telegram', status: NotificationDeliveryStatus.SENT },
        ])
        expect(telegram.send.mock.calls[0][0].recipient.properties).toEqual({ telegramChatId: '42' })
        expect((await catchError(send({ type: 'mention', channels: ['slack'] }))).statusCode).toBe(HttpStatus.BAD_REQUEST)
    })

    it('keeps the outcome of each channel in the stored notification, including a provider that skips', async () => {
        notificationChannels.register(NotificationChannel.EMAIL, { send: jest.fn().mockResolvedValue({ status: NotificationDeliveryStatus.SKIPPED, reason: 'not_connected' }) })

        const { deliveries } = await send()

        expect(deliveries[1]).toEqual({ channel: NotificationChannel.EMAIL, status: NotificationDeliveryStatus.SKIPPED, reason: 'not_connected' })
        expect(notifications().docs[0].deliveries).toEqual(deliveries)
    })

    it('gives each channel its own text and stores the inbox one', async () => {
        const email = { send: jest.fn() }
        notificationChannels.register(NotificationChannel.EMAIL, email)

        await send({
            body: 'short',
            icon: 'trophy',
            actionLabel: 'Open',
            overrides: { email: { title: 'Your official results', body: 'the long version' }, in_app: { actionLabel: 'See results' } },
        })

        expect(email.send.mock.calls[0][0].message).toMatchObject({ title: 'Your official results', body: 'the long version', icon: 'trophy', actionLabel: 'Open' })
        expect(notifications().docs[0]).toMatchObject({ title: 'Official results', body: 'short', icon: 'trophy', actionLabel: 'See results' })
    })

    it('lets a mandatory type through every mute, switch and opt out', async () => {
        const email = { send: jest.fn() }
        notificationChannels.register(NotificationChannel.EMAIL, email)
        notificationTypes.register({ type: 'password_reset', channels: [NotificationChannel.EMAIL], mandatory: true })
        setPreferences({ mutedUntil: inAnHour(), channels: { email: { enabled: false, mutedUntil: inAnHour() } }, types: { password_reset: { email: false } } })

        await send({ type: 'password_reset' })

        expect(email.send).toHaveBeenCalledTimes(1)
        expect(notificationTypes.resolve('system')?.mandatory).toBe(true)
    })

    it('silences everything or a channel until a date, never the inbox, and lets it through afterwards', async () => {
        const email = { send: jest.fn() }
        notificationChannels.register(NotificationChannel.EMAIL, email)

        setPreferences({ mutedUntil: inAnHour() })
        expect((await send()).deliveries.map(item => item.channel)).toEqual([NotificationChannel.IN_APP])

        setPreferences({ channels: { email: { mutedUntil: inAnHour() } } })
        expect((await send()).deliveries.map(item => item.channel)).toEqual([NotificationChannel.IN_APP])

        setPreferences({ mutedUntil: new Date(Date.now() - 1000), channels: { email: { mutedUntil: new Date(Date.now() - 1000) } } })
        expect((await send()).deliveries.map(item => item.channel)).toEqual([NotificationChannel.IN_APP, NotificationChannel.EMAIL])
        expect(email.send).toHaveBeenCalledTimes(1)
        expect(notifications().docs).toHaveLength(3)
    })

    it('turns a type off in one channel and opts a type into a channel it does not use by default', async () => {
        const email = { send: jest.fn() }
        const telegram = { send: jest.fn() }
        notificationChannels.register(NotificationChannel.EMAIL, email)
        notificationChannels.register('telegram', telegram)

        setPreferences({ types: { results: { email: false } } })
        await send()
        expect(email.send).not.toHaveBeenCalled()

        setPreferences({ types: { results: { telegram: true } } })
        await send()
        expect(telegram.send).toHaveBeenCalledTimes(1)
        expect(email.send).toHaveBeenCalledTimes(1)

        await send({ channels: [NotificationChannel.IN_APP] })
        expect(telegram.send).toHaveBeenCalledTimes(1)

        setPreferences({ mutedUntil: inAnHour(), types: { results: { telegram: true } } })
        await send()
        expect(telegram.send).toHaveBeenCalledTimes(1)
    })

    it('expires the notification when a retention is set', async () => {
        notificationConfig.retentionDays = 30

        await send()

        expect(notifications().docs[0].expiresAt).toBeInstanceOf(Date)
    })

    it('lists only the own notifications and counts the unread', async () => {
        await send({ title: 'first' })
        await send({ title: 'second' })
        await send({ title: 'not mine' }, otherId)

        const { items } = await listNotifications({ actor })

        expect(items.map(item => item.title).sort()).toEqual(['first', 'second'])
        expect(await countUnreadNotifications({ actor })).toEqual({ count: 2 })
        expect(await countUnreadNotifications({ actor: other })).toEqual({ count: 1 })
    })

    it('marks as read some notifications or all of them, never those of another person', async () => {
        await send({ title: 'first' })
        await send({ title: 'second' })
        await send({ title: 'not mine' }, otherId)
        const { items } = await listNotifications({ actor })

        const second = items.find(item => item.title === 'second')!

        expect(await markNotificationsRead({ actor, ids: [String(second._id)] })).toEqual({ updated: 1 })
        expect((await listNotifications({ actor, unreadOnly: true })).items.map(item => item.title)).toEqual(['first'])
        expect(await markNotificationsRead({ actor })).toEqual({ updated: 1 })
        expect(await countUnreadNotifications({ actor })).toEqual({ count: 0 })
        expect(await countUnreadNotifications({ actor: other })).toEqual({ count: 1 })
    })

    it('separates seen from read: seeing clears the count and keeps the unread ones, reading also marks as seen', async () => {
        await send({ title: 'first' })
        await send({ title: 'second' })
        await send({ title: 'not mine' }, otherId)
        const { items } = await listNotifications({ actor })

        expect(await countUnseenNotifications({ actor })).toEqual({ count: 2 })
        expect(await markNotificationsSeen({ actor })).toEqual({ updated: 2 })
        expect(await countUnseenNotifications({ actor })).toEqual({ count: 0 })
        expect(await countUnreadNotifications({ actor })).toEqual({ count: 2 })
        expect(await markNotificationsSeen({ actor })).toEqual({ updated: 0 })
        expect(await countUnseenNotifications({ actor: other })).toEqual({ count: 1 })

        await send({ title: 'third' })
        expect(await countUnseenNotifications({ actor })).toEqual({ count: 1 })

        const third = (await listNotifications({ actor })).items.find(item => item.title === 'third')!
        await markNotificationsRead({ actor, ids: [String(third._id)] })
        const stored = notifications().docs.find(doc => doc.title === 'third')!

        expect(stored.seenAt).toBeInstanceOf(Date)
        expect(stored.readAt).toBeInstanceOf(Date)
        expect(await countUnseenNotifications({ actor })).toEqual({ count: 0 })
        expect(items).toHaveLength(2)
    })

    it('dismisses with a soft delete and only for its owner', async () => {
        await send()
        const id = String((await listNotifications({ actor })).items[0]._id)

        expect((await catchError(dismissNotification({ actor: other, id }))).statusCode).toBe(HttpStatus.NOT_FOUND)
        expect(await dismissNotification({ actor, id })).toEqual({ id })
        expect((await listNotifications({ actor })).items).toHaveLength(0)
        expect(notifications().docs).toHaveLength(1)
        expect(notifications().docs[0].deletedAt).toBeInstanceOf(Date)
    })

    it('answers one notification of the person and nothing of another person', async () => {
        await send({ title: 'mine' })
        const id = String((await listNotifications({ actor })).items[0]._id)

        expect(await getNotification({ actor, id })).toMatchObject({ title: 'mine' })
        expect((await catchError(getNotification({ actor: other, id }))).statusCode).toBe(HttpStatus.NOT_FOUND)
    })

    it('sends to many people at once, each with its own preferences, and reports the failures apart', async () => {
        const email = { send: jest.fn() }
        notificationChannels.register(NotificationChannel.EMAIL, email)
        const created: unknown[] = []
        eventBus.subscribe(NotificationEventType.CREATED, async event => { created.push(event.payload) })
        setPreferences({ channels: { email: { enabled: false } } })
        const ghost = new ObjectId()

        const { results } = await sendNotifications({
            scope: system(),
            payloads: [
                { userId: String(userId), type: 'results', title: 'for Ana' },
                { userId: String(otherId), type: 'results', title: 'for Luis' },
                { userId: String(ghost), type: 'results', title: 'nobody' },
                { userId: String(otherId), type: 'unknown', title: 'broken' },
            ],
        })

        expect(results.map(item => item.deliveries.map(delivery => delivery.channel))).toEqual([
            [NotificationChannel.IN_APP],
            [NotificationChannel.IN_APP, NotificationChannel.EMAIL],
            [],
            [],
        ])
        expect(results[0].notification).toMatchObject({ title: 'for Ana' })
        expect(results[2].notification).toBeUndefined()
        expect(results[3].error).toBeDefined()
        expect(notifications().docs.map(doc => doc.title).sort()).toEqual(['for Ana', 'for Luis'])
        expect(email.send).toHaveBeenCalledTimes(1)
        expect(created).toHaveLength(2)
        expect((await listNotifications({ actor })).items.map(item => item.title)).toEqual(['for Ana'])
    })

    it('only lets a trusted scope send to many', async () => {
        const error = await catchError(sendNotifications({ actor, payloads: [] }))

        expect(error.statusCode).toBe(HttpStatus.FORBIDDEN)
    })

    it('notifies from an event of the bus, to one person or to many, and never breaks the publisher', async () => {
        const bus = new EventBus()
        notifyOn<{ users: string[] }>({
            eventType: 'results.official',
            events: bus,
            build: payload => payload.users.map(id => ({ userId: id, type: 'results', title: 'Official' })),
        })
        notifyOn({ eventType: 'results.broken', events: bus, build: () => { throw new Error('boom') } })

        await bus.publish({ type: 'results.official', payload: { users: [String(userId), String(otherId)] } })
        const broken = await bus.publish({ type: 'results.broken', payload: {} })

        expect(notifications().docs).toHaveLength(2)
        expect(broken.errors).toHaveLength(0)
    })
})
