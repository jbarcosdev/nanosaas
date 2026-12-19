# Users and authentication

`nanosaas/users`: `createUser`, `syncExternalUser`, `getUserByExternalId`, `updateUser`, `getUserById`, `ListUsersByProps`, `deleteUser`, `disableUser`, `enableUser`, `changePassword`, `setUserAvatar`, `removeUserAvatar`. Email is the identity (no usernames in the core). Roles: `UserRole.USER` and `UserRole.ADMIN` (platform admin); register more with `userRoles.register('agent')`. `role` and `properties` are never writable by a client.

`nanosaas/authentication`:

| Function | What it does |
|---|---|
| `register` | rate limit by ip, validates, creates the user with default preferences from the session, creates the personal organization, logs in |
| `login` | rate limit by account and ip (`rateLimit: true`), same 401 for unknown user and wrong password, new refresh token family |
| `refreshSession` | rotates the refresh token; a reused token revokes its whole family after a short grace period |
| `logout`, `revokeUserSessions` | revoke one family or all of a user |
| `recoverPassword` | rate limited, sends the reset link through the `EmailProvider`, answers nothing about whether the user exists |
| `issuePasswordResetToken`, `resetPassword` | one use reset tokens (15 min) |
| `verifySessionToken` | reads an access token |
| `issueDelegatedToken`, `verifyDelegatedToken` | short lived token with scopes for a control plane that administers isolated tenants, see [permissions](permissions.md) |
| `revokeToken`, `isTokenRevoked` | generic revoked token list by `jti` |

## Avatar

The user has an `avatarUrl` (an https URL of up to 2048 characters). Your app stores the image wherever it wants and gives nanosaas only the address. `setUserAvatar({ id, payload: { avatarUrl }, actor })` and `removeUserAvatar({ id, actor })` answer the updated user. Only the user changes their own avatar (another user answers 403 and no session 401); a trusted flow without a session, like a social login that copies the photo of the provider, passes `scope: Scope.system(reason)` instead of the actor. An address that is not https answers 400 `INVALID_AVATAR_URL`. `avatarUrl` is never writable through `updateUser`, so a client cannot set it with a profile form.

## Origin

The user has an `origin` that says how the account was created: `UserOrigin.FORM` when the person registered with an email and a password, and the identifier of the provider (`google`, `microsoft`, `github`, or any provider that you register, since the set is open) when the account was created by a social login. It is set once, when the user is created, and it does not change if the person later signs in another way. It is never writable through `register` or `updateUser`, so a client cannot choose it. Accounts created before this field existed have no `origin`.

## External users

When your users live in another system (a product that embeds yours, a directory), that system is the source of truth and nanosaas keeps a mirror of each person, identified by `externalId`: unique when present, up to 255 characters without `<`, `>` or control characters, and never writable through `register` or `updateUser`.

```typescript
const { user, created } = await syncExternalUser({
    externalId: 'cus_8421',
    payload: { email: 'ana@mesa.app', firstName: 'Ana', preferences: { timezone: { ianaIdentifier: 'America/Guayaquil' } } },
    placeholderDomain: 'mesa.users.invalid',
    scope: Scope.system('the product syncs one of its people'),
})

const session = await startUserSession({ userId: String(user._id), scope: Scope.system('the product opens a session for one of its people') })
```

- `syncExternalUser` and `startUserSession` act for any person, so call them only after you authenticated the other system, with a trusted `scope` (or a platform admin as `actor`).
- The fields that arrive replace the stored ones and the missing ones are kept. A new user has no password and cannot log in with one. Its `origin` is `UserOrigin.EXTERNAL`, or the one you pass.
- The email is still unique, and an external user never takes over another account. Without a `placeholderDomain`, a missing email answers 400 and one that belongs to another account answers 409.
- With a `placeholderDomain` (use a name under `.invalid`, which never receives mail) neither of them fails: the user gets `placeholderEmailOf(externalId, domain)` and a real email that was taken is kept in `properties.contactEmail`. Check `isPlaceholderEmail` before sending a message or showing the address.
- `startUserSession` answers 404 for an unknown user and 403 `ACCOUNT_DISABLED` for a disabled one.
- To remove the person, use `disableUser`, or `deleteUser` with `hardDelete: true`. A soft deleted user still holds its email and `externalId`, so syncing it again answers 409.
- `recoverPassword`, `changePassword` and the social login do not know that an account is external: refuse them in your app if the other system must be the only way in.

## Changing a password and removing fields

`changePassword({ id, password, sessionId, actor })` changes the password and closes the other sessions, and `resetPassword` does the same. To ask for the current password first, as a settings screen does, add `requireCurrentPassword: true` and `currentPassword`: a missing one answers 400 `CURRENT_PASSWORD_REQUIRED`, a wrong one 400 `INVALID_CURRENT_PASSWORD` (not 401, so a client does not log the person out). With `rateLimit: true` the wrong attempts are limited by account (5 in 15 minutes, then 429 with `retryAfterSeconds`, even for the right password), and a success forgets them.

`updateUser` keeps the sibling fields and does not remove a field that arrives empty or `null`. To remove fields, list their paths in `unset`: `updateUser({ id, payload: { firstName: 'Ana' }, unset: ['lastName', 'preferences.timezone'], actor })`. `email`, `password` and `_id` cannot be removed (400), and the paths a client cannot write (`role`, `properties`, the extensions that are not `clientWritable`) are ignored, as they are for `payload`.

## Preferences

The user keeps its `preferences`: `language`, `country`, `currency`, `timezone`, `reports` and `notifications`, plus whatever your product adds with an [extension](extensions.md). `preferences.notifications` decides what the person receives (channels, mutes and types they switched off) and is described in [notifications](notifications.md#preferences). The person edits it with `updateUser`, like any other field.

## How long a session lasts

The access token lasts one hour and the refresh token 30 days, with an absolute limit of 90 days for the whole session (7 and 7 for admins, or less if you set less). Set them with `configure({ accessTokenTtlSeconds, refreshTokenTtlDays, refreshTokenMaxAgeDays })`, with the variables `<PREFIX>_ACCESS_TOKEN_TTL_SECONDS`, `<PREFIX>_REFRESH_TOKEN_TTL_DAYS` and `<PREFIX>_REFRESH_TOKEN_MAX_AGE_DAYS`, or per tenant inside `runWithConfigs`. A value that is not a number greater than zero is refused when it is read, so a typo does not make every session expire at once. Refresh tokens are stored hashed.

Access tokens are checked by their signature and their expiry, without reading the database, so an app can serve a request without a query. The price is that a token cannot be taken back: when a session is revoked, a password is changed or an account is [disabled](#disabling-an-account), the access tokens that were already issued keep working until they expire, at most `accessTokenTtlSeconds` (one hour by default). Refreshing and logging in stop at once. To shorten that window, lower the lifetime of the access token: `accessTokenTtlSeconds: 600` (10 minutes) or `300` (5 minutes) means that a revoked person can act for at most that long. The cost is more calls to `refreshSession`, one per access token, so do not go much below five minutes, and let the client refresh a little before the token expires. If a few routes must react at once (the ones that spend money or change data), also check the state of the user in them.

## Disabling an account

`disableUser({ id, actor })` blocks an account without deleting anything, and `enableUser({ id, actor })` lets it back in. They need a platform admin as `actor` (`UserRole.ADMIN`), or a trusted `scope` for a flow that runs on its own, such as the back office of a product. The user cannot disable or enable themselves, and `disabledAt` is never writable through `register` or `updateUser`.

- `disabledAt` is the moment it was disabled and is part of the user. Disabling twice keeps the first moment.
- `login` answers 403 `ACCOUNT_DISABLED`, but only after the password was right, so the answer does not tell a stranger which accounts exist (a wrong password still answers 401).
- `refreshSession` refuses the token and revokes its whole session (401). The social login redirects to the error page with `OAuthFailure.ACCOUNT_DISABLED` and creates no session.
- Everything that already belongs to the user stays: data, memberships and integrations. Enabling brings the account back as it was.
- Access tokens already issued keep working until they expire, see [how long a session lasts](#how-long-a-session-lasts). Code that runs on behalf of the user without a request (a scheduler, for example) should read `disabledAt`, which `profileOf` and `actor.profile` carry, and skip them.

Events: `AuthEventType.USER_REGISTERED`, `LOGIN_SUCCEEDED`, `LOGIN_FAILED` (with `locked`), `PASSWORD_CHANGED` (a password was changed, by the user or by a reset), `PASSWORD_CHANGE_FAILED` (a wrong current password, with `locked`), `PASSWORD_RECOVERY_REQUESTED`, `PASSWORD_RECOVERY_FAILED`. Hook your alerts and your notifications there.

Email: implement `EmailProvider` (`send({ to, template, language, data })`) and call `setEmailProvider`. Templates are `EmailTemplate.PASSWORD_RESET` and `ORGANIZATION_INVITATION`; rendering is yours.
