# API keys

An API key is a long lived credential that a person creates so another program acts for them: a script, a command line tool, an integration, or a resource of your app that receives calls from outside. Unlike the access token of a session it does not expire by itself, it can be listed and it can be revoked one by one.

## The brand of the keys

A key looks like `myapp_8Jd0…`: a prefix, `_` and 32 random bytes. The prefix is your `appName` in lowercase (`My App` gives `my_app`). Set another one with `configure({ apiKeyPrefix: 'ma' })` or the variable `<PREFIX>_API_KEY_PREFIX`. It only has letters, numbers and underscores between them. Changing it does not invalidate the keys already issued, but `isApiKey` stops recognizing them.

## Issuing

```ts
import { issueApiKey } from 'nanosaas/api-keys'

const { key, id, hint } = await issueApiKey({ actor, payload: { name: 'Laptop', expiresAt: '2030-01-01' } })
```

- `key` is answered once. Only its hash is stored, so a lost key is replaced by a new one.
- `name` is required. `expiresAt` is optional and has to be in the future; without it the key works until it is revoked.
- `hint` (`myapp_...Xy9a`) lets the person tell one key from another.
- The key remembers the active organization of the actor.
- `purpose` says what the key is for (`ApiKeyPurpose.API` by default). A key issued for one purpose never works for another.
- `resourceId` binds the key to one resource of your app, for example the job that the key can trigger. Check before issuing that the actor can manage that resource.

## Verifying

```ts
import { isApiKey, verifyApiKey } from 'nanosaas/api-keys'

if (isApiKey(token)) {
    const { userId, organizationId, resourceId } = await verifyApiKey({ key: token })
}
```

It answers 401 `INVALID_TOKEN` for a key that is unknown, revoked, expired or of another purpose, and for a key whose owner is deleted or [disabled](users-and-authentication.md#disabling-an-account). It reads the database on every call, so a revocation works at once. It also records `lastUsedAt`, at most every five minutes.

It answers who the key belongs to, not an actor: build it as you do for a session, and check that the person still belongs to `organizationId` if you use it.

A key is not a session. Decide which routes accept one, and accept it only there: managing keys, changing the password or deleting the account should ask for a session. A key of a platform operator acts for that operator, so keep the routes that accept keys narrow.

## Accepting keys in `BaseController`

By default the routes of `BaseController` only accept session tokens. `setApiKeyAccess` says which requests may use a key instead:

```ts
import { setApiKeyAccess } from 'nanosaas/http'

setApiKeyAccess({
    allows: request => !SESSION_ONLY_ROUTES.has(request.routeKey),
    purpose: 'api',
})
```

The actor of an accepted key is built from its owner and has no session, so it can do what the person can do, in any of their organizations: leave out of `allows` the routes that manage keys or credentials, delete things or issue tokens that would outlive the key. A key bound to a `resourceId` is never accepted here. The organization is resolved from the request, as with a session. `purpose` is optional (`ApiKeyPurpose.API` by default).

## Listing and revoking

```ts
import { listApiKeys, revokeApiKey, revokeApiKeys } from 'nanosaas/api-keys'

const keys = await listApiKeys({ actor })
await revokeApiKey({ actor, id })
await revokeApiKeys({ actor })
await revokeApiKeys({ scope: Scope.system('the job was deleted'), resourceId: jobId })
```

`listApiKeys` answers every key with its `status` (`ApiKeyStatus.ACTIVE`, `EXPIRED` or `REVOKED`), newest first. `statuses` keeps only some of them:

```ts
await listApiKeys({ actor, statuses: [ApiKeyStatus.ACTIVE] })
```

A person sees and revokes only their own keys. A trusted `scope` revokes the keys of a `userId` or of a `resourceId` and needs one of the two. To rotate the keys of a resource, revoke them and issue a new one.

Changing the password or closing the sessions does not revoke the API keys. Call `revokeApiKeys` if your app should.

## Purposes and who can use them

```ts
import { apiKeyPurposes } from 'nanosaas/api-keys'

apiKeyPurposes.register({
    purpose: 'api',
    maxActive: 5,
    assertAllowed: async ({ userId }) => {
        if (!await hasPaidPlan(userId)) throw new HttpError({ statusCode: HttpStatus.PAYMENT_REQUIRED, errorMessage: ErrorMessage.NEED_TO_UPGRADE_SUBSCRIPTION })
    },
})
```

- `assertAllowed` runs when a key is issued and every time it is verified, so a person who loses the plan loses the access without losing the keys. What it throws is what the caller gets. Without it everybody can use keys.
- `maxActive` limits the usable keys of a person for a purpose (and resource), 20 by default. Over it the answer is 409 `API_KEY_LIMIT_REACHED`.
- An unknown purpose answers 400 `INVALID_API_KEY_PURPOSE`.

## Events and indexes

`ApiKeyEventType.CREATED` and `REVOKED` are published for one key, to alert or to record the activity. `revokeApiKeys` publishes nothing.

Add `API_KEY_INDEXES` to `ensureIndexes`.
