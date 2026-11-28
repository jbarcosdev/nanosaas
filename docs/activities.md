# Activities

`nanosaas/activities` records what happens in the product (`listActivities` needs `activities.read`, so a plain member does not see what others did): `trackActivity` (never throws), `trackActivityStrict`, `listActivities`.

- Types are `ActivityType` plus whatever the app registers with `activityTypes.register('exported_report')`.
- Each activity keeps the client session, the active organization, the optional `pageUrl` and `properties`. Without a user it is an anonymous visit.
- `activityConfig.retentionDays` sets `expiresAt` (a TTL index removes it).
- `subscribeActivityTracking()` records the events of the other modules: registered, login, organization created, member added or removed, integration connected or disconnected, subscription changed. Pass `types` to record only some.
- `ACTIVITY_INDEXES` has the indexes.
