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
    getNotificationPreferences,
    listNotifications,
    markNotificationsRead,
    markNotificationsSeen,
    notificationChannels,
    notificationConfig,
    notificationTypes,
    notifyOn,
    sendNotification,
    updateNotificationPreference,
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
const preferences = () => fakeMongo.collection('notification_preferences')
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
            { channel: NotificationChannel.EMAIL, status: NotificationDeliveryStatus.SKIPPED },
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
            recipient: { userId: String(userId), email: 'ana@mail.com', language: 'es' },
            message: { type: 'results', title: 'Official results', body: 'You won', url: undefined, data: undefined },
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
        expect(deliveries[1]).toEqual({ channel: NotificationChannel.EMAIL, status: NotificationDeliveryStatus.FAILED, error: 'smtp down' })
        expect(failed).toEqual([{ userId: String(userId), type: 'results', channel: NotificationChannel.EMAIL, error: 'smtp down' }])
    })

    it('respects the account switches and the preferences of each type', async () => {
        const email = { send: jest.fn() }
        notificationChannels.register(NotificationChannel.EMAIL, email)

        fakeMongo.collection('users').docs[0].preferences = { notifications: { emailEnabled: false } }
        expect((await send()).deliveries.map(item => item.channel)).toEqual([NotificationChannel.IN_APP])

        fakeMongo.collection('users').docs[0].preferences = {}
        await updateNotificationPreference({ actor, payload: { type: 'results', channel: NotificationChannel.IN_APP, enabled: false } })
        const { notification, deliveries } = await send()

        expect(notification).toBeUndefined()
        expect(deliveries.map(item => item.channel)).toEqual([NotificationChannel.EMAIL])
        expect(email.send).toHaveBeenCalledTimes(1)
    })

    it('turns off a whole channel with the switches of the account', async () => {
        notificationChannels.register(NotificationChannel.EMAIL, { send: jest.fn() })

        fakeMongo.collection('users').docs[0].preferences = { notifications: { inAppEnabled: false } }
        const { notification, deliveries } = await send()

        expect(notification).toBeUndefined()
        expect(deliveries.map(item => item.channel)).toEqual([NotificationChannel.EMAIL])

        notificationTypes.register({ type: 'alert', channels: [NotificationChannel.SMS, NotificationChannel.WHATSAPP] })
        fakeMongo.collection('users').docs[0].preferences = { notifications: { smsEnabled: false, whatsappEnabled: true } }
        const sms = { send: jest.fn() }
        const whatsapp = { send: jest.fn() }
        notificationChannels.register(NotificationChannel.SMS, sms)
        notificationChannels.register(NotificationChannel.WHATSAPP, whatsapp)
        await send({ type: 'alert' })

        expect(sms.send).not.toHaveBeenCalled()
        expect(whatsapp.send).toHaveBeenCalledTimes(1)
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

    it('answers the preferences of every type and channel, on by default', async () => {
        await updateNotificationPreference({ actor, payload: { type: 'results', channel: NotificationChannel.EMAIL, enabled: false } })
        await updateNotificationPreference({ actor, payload: { type: 'results', channel: NotificationChannel.EMAIL, enabled: false } })

        const view = await getNotificationPreferences({ actor })

        expect(preferences().docs).toHaveLength(1)
        expect(view).toEqual(expect.arrayContaining([
            { type: 'results', channel: NotificationChannel.IN_APP, enabled: true },
            { type: 'results', channel: NotificationChannel.EMAIL, enabled: false },
            { type: 'system', channel: NotificationChannel.IN_APP, enabled: true },
        ]))
        expect(await getNotificationPreferences({ actor: other })).toEqual(expect.arrayContaining([{ type: 'results', channel: NotificationChannel.EMAIL, enabled: true }]))
    })

    it('refuses a preference for a channel that the type does not use', async () => {
        const error = await catchError(updateNotificationPreference({ actor, payload: { type: 'results', channel: NotificationChannel.SMS, enabled: false } }))

        expect(error.statusCode).toBe(HttpStatus.BAD_REQUEST)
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
