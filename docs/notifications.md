# Notifications

`nanosaas/notifications` is the inbox of a person and the delivery of a message to the channels that the person accepts. It stores the notifications, lists them, counts the unread ones, marks them as read, keeps the preferences of each person and hands the message to a provider for each channel (email, SMS, WhatsApp, push). It does not decide when to notify or what to say: your app does, usually from an event of the bus.

## Types and channels

A notification has a `type`, which you register, and goes to channels (`NotificationChannel`: `IN_APP`, `EMAIL`, `SMS`, `WHATSAPP`, `PUSH`). A type says which channels it uses by default; without `channels` it is only `IN_APP`.

```ts
import { NotificationChannel, notificationTypes } from 'nanosaas/notifications'

notificationTypes.register(
    { type: 'order_shipped', channels: [NotificationChannel.IN_APP, NotificationChannel.EMAIL] },
    { type: 'weekly_summary', channels: [NotificationChannel.EMAIL] },
)
```

`IN_APP` is built in: the notification is stored and the person reads it with `listNotifications`. Every other channel needs a provider, the same way the email provider is a port:

```ts
import { NotificationChannel, notificationChannels } from 'nanosaas/notifications'

notificationChannels.register(NotificationChannel.EMAIL, {
    async send ({ recipient, message }) {
        await mailer.send({ to: recipient.email, language: recipient.language, subject: message.title, text: message.body })
    },
})
```

`recipient` carries `userId`, `email` and `language` (from the stored preferences of the user). `message` carries `type`, `title`, `body`, `url` and `data`. A provider that throws does not break anything: the delivery is answered as `FAILED` and `NotificationEventType.DELIVERY_FAILED` is published. A channel without a provider is answered as `SKIPPED`.

## Sending

Only a trusted scope sends (403 for anyone else), because a person never notifies another person directly.

```ts
import { Scope } from 'nanosaas/common'
import { sendNotification } from 'nanosaas/notifications'

const { notification, deliveries } = await sendNotification({
    scope: Scope.system('order shipped'),
    payload: { userId, type: 'order_shipped', title: 'Your order is on its way', url: '/orders/42', data: { orderId: '42' } },
})
```

- `channels` in the payload narrows the channels of the type for this notification.
- A user that does not exist or is disabled gets nothing.
- Before sending, each channel is checked against the person: the switches in `preferences.notifications` of the user (`inAppEnabled`, `emailEnabled`, `pushEnabled`, `smsEnabled`, `whatsappEnabled`) turn off a whole channel when they are `false`, and the preferences below turn off one type in one channel.
- The answer has the stored `notification` (when `IN_APP` was used) and one `deliveries` entry per channel with its `NotificationDeliveryStatus` (`SENT`, `FAILED`, `SKIPPED`).
- `notificationConfig.retentionDays` sets `expiresAt` on the stored notification (a TTL index removes it).

## From an event

`notifyOn` ties a type of the bus to a notification. `build` answers one payload, a list (to notify many people) or nothing, and it can be async to look people up. A failure is logged and never breaks the publisher.

```ts
import { notifyOn } from 'nanosaas/notifications'

notifyOn<OrderEvent>({
    eventType: 'order.shipped',
    build: event => ({ userId: event.userId, type: 'order_shipped', title: 'Your order is on its way', data: { orderId: event.orderId } }),
})
```

## What a person does

These take the `actor` and only reach the notifications of that person.

```ts
import { countUnreadNotifications, countUnseenNotifications, dismissNotification, listNotifications, markNotificationsRead, markNotificationsSeen } from 'nanosaas/notifications'

const { items, hasMore } = await listNotifications({ actor, unreadOnly: true, options: { page: 1, limit: 20 } })
const { count } = await countUnseenNotifications({ actor })
await markNotificationsSeen({ actor })
await markNotificationsRead({ actor, ids: [id] })
await dismissNotification({ actor, id })
```

A notification is **seen** when the person knew it was there (they opened the inbox) and **read** when they opened that notification. `seenAt` and `readAt` are separate: `countUnseenNotifications` is what a bell badge shows and `markNotificationsSeen` clears it when the inbox opens, while `countUnreadNotifications` and `listNotifications` with `unreadOnly` keep the notifications that were not opened. Reading a notification also marks it as seen. Without `ids`, `markNotificationsSeen` and `markNotificationsRead` take all of them. `dismissNotification` is a soft delete.

## Preferences

`getNotificationPreferences` answers every registered type with each of its channels and whether it is enabled (on by default). `updateNotificationPreference` changes one; the channel must be one of the type.

```ts
import { getNotificationPreferences, updateNotificationPreference } from 'nanosaas/notifications'

await updateNotificationPreference({ actor, payload: { type: 'weekly_summary', channel: NotificationChannel.EMAIL, enabled: false } })
const view = await getNotificationPreferences({ actor })
```

## Events

`NotificationEventType.CREATED` (a notification was stored) and `NotificationEventType.DELIVERY_FAILED` (a provider failed, with `channel` and `error`).

## Indexes

`NOTIFICATION_INDEXES` has the indexes of the notifications and of the preferences. Add it to `ensureIndexes`.
