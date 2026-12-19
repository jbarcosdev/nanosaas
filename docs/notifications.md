# Notifications

`nanosaas/notifications` is the inbox of a person and the delivery of a message to the channels that the person accepts. It stores the notifications, lists them, counts the unread and the unseen ones, marks them as read, and hands the message to a provider for each channel (email, SMS, WhatsApp, push, or any channel that your product registers). It does not decide when to notify or what to say: your app does, usually from an event of the bus.

## Types and channels

A notification has a `type`, which you register, and goes to channels. A type is the category of the notification (`reaction`, `mention`, `order_shipped`) and says which channels it uses by default; without `channels` it is only `in_app`.

```ts
import { NotificationChannel, notificationTypes } from 'nanosaas/notifications'

notificationTypes.register(
    { type: 'order_shipped', channels: [NotificationChannel.IN_APP, NotificationChannel.EMAIL] },
    { type: 'weekly_summary', channels: [NotificationChannel.EMAIL] },
    { type: 'password_reset', channels: [NotificationChannel.EMAIL], mandatory: true },
)
```

Names of types and channels are used as keys of the preferences of the user, so they must not contain dots: use underscores (`order_shipped`, `my_channel`). A dot in a key breaks the paths that update a document in MongoDB.

A channel is a string. `NotificationChannel` names the built in ones (`in_app`, `email`, `push`, `sms`, `whatsapp`), and any other string is valid once a provider is registered for it, so your product can add `telegram`, `slack` or whatever its users connect. A channel that is neither built in nor registered is refused with a 400.

`in_app` is built in: the notification is stored and the person reads it with `listNotifications`. Every other channel needs a provider, the same way the email provider is a port:

```ts
import { NotificationDeliveryStatus, notificationChannels } from 'nanosaas/notifications'

notificationChannels.register('telegram', {
    async send ({ recipient, message }) {
        const chatId = recipient.properties?.telegramChatId
        if (!chatId) return { status: NotificationDeliveryStatus.SKIPPED, reason: 'not_connected' }

        await telegram.sendMessage(chatId, `${message.title}\n${message.body}`)
    },
})
```

`recipient` carries `userId`, `email`, `language` (from the stored preferences of the user) and the `properties` of the user, where your app can keep the address of a channel. `message` carries `type`, `title`, `body`, `url`, `icon`, `actionLabel` and `data`.

A provider that returns nothing is answered as `SENT`. It can return `SKIPPED` with a `reason` when the person has no destination for that channel. A provider that throws does not break anything: the delivery is answered as `FAILED` with the message as `reason` and `NotificationEventType.DELIVERY_FAILED` is published. A channel without a provider is answered as `SKIPPED` with the reason `no_provider`.

A `mandatory` type (security alerts, a password reset) ignores every preference of the person: mutes, switched off channels and switched off types. It still goes only through the channels that it declares. The built in `system` type is mandatory.

## Sending

Only a trusted scope sends (403 for anyone else), because a person never notifies another person directly.

```ts
import { Scope } from 'nanosaas/common'
import { sendNotification } from 'nanosaas/notifications'

const { notification, deliveries } = await sendNotification({
    scope: Scope.system('order shipped'),
    payload: {
        userId,
        type: 'order_shipped',
        title: 'Your order is on its way',
        body: 'It arrives on Friday',
        url: '/orders/42',
        icon: 'package',
        actionLabel: 'Track order',
        data: { orderId: '42' },
        overrides: { email: { title: 'Order 42 has shipped', body: 'The full detail of your order...' } },
    },
})
```

- `channels` in the payload replaces the channels of the type for this notification.
- `overrides` gives a channel its own `title`, `body`, `url`, `icon` and `actionLabel`: a push has little room, an email carries the detail. A channel uses its override and falls back to the values of the payload. The notification that the inbox stores uses the payload plus the override of `in_app`.
- A user that does not exist or is disabled gets nothing.
- The external channels are delivered first and the notification is stored once, with the result of every channel in `deliveries` (`channel`, `status` as `NotificationDeliveryStatus` `sent`, `failed` or `skipped`, and an optional `reason`). Only a notification that goes to `in_app` is stored; the answer has it and the same `deliveries`.
- `notificationConfig.retentionDays` sets `expiresAt` on the stored notification (a TTL index removes it).

To notify many people, `sendNotifications` takes a list of payloads, loads the users at once, delivers with a limited concurrency (`concurrency`, 10 by default) and stores the notifications in batches. It answers one result per payload, in order, with its `deliveries`, its `notification` and an `error` when that payload failed, so one bad payload does not stop the rest.

```ts
const { results } = await sendNotifications({ scope: Scope.system('weekly summary'), payloads })
```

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
import { countUnreadNotifications, countUnseenNotifications, dismissNotification, getNotification, listNotifications, markNotificationsRead, markNotificationsSeen } from 'nanosaas/notifications'

const { items, hasMore } = await listNotifications({ actor, unreadOnly: true, options: { page: 1, limit: 20 } })
const notification = await getNotification({ actor, id })
const { count } = await countUnseenNotifications({ actor })
await markNotificationsSeen({ actor })
await markNotificationsRead({ actor, ids: [id] })
await dismissNotification({ actor, id })
```

A notification is **seen** when the person knew it was there (they opened the inbox) and **read** when they opened that notification. `seenAt` and `readAt` are separate: `countUnseenNotifications` is what a bell badge shows and `markNotificationsSeen` clears it when the inbox opens, while `countUnreadNotifications` and `listNotifications` with `unreadOnly` keep the notifications that were not opened. Reading a notification also marks it as seen. Without `ids`, `markNotificationsSeen` and `markNotificationsRead` take all of them. `dismissNotification` is a soft delete.

## Preferences

What a person receives is decided by `preferences.notifications` of the user. The person changes it with the normal update of the user, and only what they changed is stored: whatever is not set follows the type.

Keys of `channels` and `types` are the names of your channels and types, so they follow the same rule: no dots, underscores instead.

- `channels`: one entry per channel, with `enabled` (`false` switches the channel off) and `mutedUntil`. It works for the built in channels and for the ones that your product registers.
- `mutedUntil`: silences every channel until that date. nanosaas only stores and compares the date, your app decides which ranges it offers (8 hours, 24 hours, until tomorrow).
- `types`: for each type, which channels the person switched off (`false`) or switched on (`true`). A `true` adds a channel that the type does not use by default, for a person who connected one of their own.

```ts
preferences.notifications = {
    mutedUntil: new Date(Date.now() + 8 * 60 * 60 * 1000),
    channels: { telegram: { enabled: false }, email: { mutedUntil } },
    types: { reaction: { push: false }, mention: { telegram: true } },
}
```

For each channel of a notification the rules go in this order:

1. `in_app` is always stored: it cannot be switched off or silenced, so a muted person still finds everything in the inbox.
2. A `mandatory` type goes out through its channels and nothing else is checked.
3. An active mute (`mutedUntil` of the person or of the channel) leaves the channel out.
4. A channel with `enabled: false` is left out.
5. A type switched off for that channel is left out.
6. Otherwise the channel goes out if the type uses it, or if the person switched it on for that type. A `channels` list in the payload replaces the channels of the type and does not add the ones that the person switched on.

A channel for which the person has no destination is not an error: its provider answers `SKIPPED`.

## Events

`NotificationEventType.CREATED` (a notification was stored) and `NotificationEventType.DELIVERY_FAILED` (a provider failed, with `channel` and `error`).

## Indexes

`NOTIFICATION_INDEXES` has the indexes of the notifications. Add it to `ensureIndexes`.
