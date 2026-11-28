# Users and authentication

`nanosaas/users`: `createUser`, `updateUser`, `getUserById`, `ListUsersByProps`, `deleteUser`, `changePassword`. Email is the identity (no usernames in the core). Roles: `UserRole.USER` and `UserRole.ADMIN` (platform admin); register more with `userRoles.register('agent')`. `role` and `properties` are never writable by a client.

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

Refresh tokens are stored hashed, with a lifetime of 30 days and an absolute limit of 90 (7 and 7 for admins).

Events: `AuthEventType.USER_REGISTERED`, `LOGIN_SUCCEEDED`, `LOGIN_FAILED` (with `locked`), `PASSWORD_RECOVERY_REQUESTED`, `PASSWORD_RECOVERY_FAILED`. Hook your alerts there.

Email: implement `EmailProvider` (`send({ to, template, language, data })`) and call `setEmailProvider`. Templates are `EmailTemplate.PASSWORD_RESET` and `ORGANIZATION_INVITATION`; rendering is yours.
