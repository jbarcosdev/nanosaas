# Getting started

```ts
import { configure, setEmailProvider } from 'nanosaas/common'

configure({
    appName: 'myapp',
    dbUri: process.env.DB_URI,
    apiBaseUrl: 'https://api.myapp.com',
    supportedLanguages: ['en', 'es'],
})
```

Resolution order for every setting: inside `runWithConfigs` (one request of a multi tenant runtime) the context wins, then `configure`, then the environment. The brand of your solution is one setting, `appName` (`nanosaas` by default). It gives the prefix of the variables (`MYAPP_`), the default name of the database, the issuer of the tokens, the `source` of the reports of errors and the name that the connection shows in MongoDB (`appName` of the driver). Each of them can be set apart (`envPrefix`, `dbName`, `tokenIssuer`), for example when you already have variables with another prefix. The variables are `<PREFIX>_DB_URI`, `_DB_NAME`, `_TOKEN_ISSUER`, `_TOKEN_KEY_VERSION`, `_API_BASE_URL`, `_ENCRYPTION_KEY`, `_MONGO_MAX_POOL_SIZE`, `_ACCESS_TOKEN_TTL_SECONDS`, `_REFRESH_TOKEN_TTL_DAYS`, `_REFRESH_TOKEN_MAX_AGE_DAYS` and `_API_KEY_PREFIX` (see [API keys](api-keys.md)) (see [how long a session lasts](users-and-authentication.md#how-long-a-session-lasts)). The prefix is the name in capital letters (`appName: 'myapp'` gives `MYAPP_DB_URI`, a name with other characters like `My App` gives `MY_APP_`). `JWT_SECRET`, `JWT_SECRET_V<n>` and the keys of the OAuth providers are not prefixed. Set `envPrefix` before anything else runs, it also decides which keys are read inside a context.

Secrets: `JWT_SECRET` (key version 1) and `JWT_SECRET_V<n>` for rotation. Set `tokenKeyVersion` to sign with a newer key; tokens signed with older versions keep verifying while their key is still configured.

The master keys of the encryption are variables of the process, `<PREFIX>_ENCRYPTION_KEY_V1` and so on (see [encryption](encryption.md)). Nothing loads `.env` for you: do it in your app.

`register` creates a personal organization for every new user. If the users of your database are not members of any organization (the end users of a tenant, for example), set `personalOrganization: false` in `configure`, or `<PREFIX>_PERSONAL_ORGANIZATION=false` in the environment or in a tenant context.

## Collection names

Every collection of the package has one standard name (`users`, `refresh_tokens`, `organizations`, `memberships`, `invitations`, `billing_accounts`, `billing_transactions`, `subscriptions`, `integrations`, `activities`, `notifications`, `notification_preferences`, `verifications`, `rate_limits`, `oauth_states`, `revoked_tokens`), the same in every product. There is no per collection name: a name you already use is renamed in your migration, not configured. The only setting is `collectionPrefix` (empty by default, `<PREFIX>_COLLECTION_PREFIX` in the environment or in a tenant context), for a solution that shares its database with something else. It applies to the collections of the package and never to the ones of the app that use `MongoRepository`; the specs of the indexes are written with the standard names and `ensureIndexes` adds the prefix.

## Indexes

Each module exports its index specs. Apply them from a deploy step, never from a request:

```ts
import { ensureIndexes } from 'nanosaas/db'
import { USER_INDEXES } from 'nanosaas/users'
import { AUTH_INDEXES } from 'nanosaas/authentication'
import { ORGANIZATION_INDEXES } from 'nanosaas/organizations'
import { GROUP_INDEXES } from 'nanosaas/groups'
import { BILLING_INDEXES } from 'nanosaas/billing'
import { INTEGRATION_INDEXES } from 'nanosaas/integrations'
import { ACTIVITY_INDEXES } from 'nanosaas/activities'
import { NOTIFICATION_INDEXES } from 'nanosaas/notifications'
import { VERIFICATION_INDEXES } from 'nanosaas/verifications'

await ensureIndexes(db, [...USER_INDEXES, ...AUTH_INDEXES, ...ORGANIZATION_INDEXES, ...GROUP_INDEXES, ...BILLING_INDEXES, ...INTEGRATION_INDEXES, ...ACTIVITY_INDEXES, ...NOTIFICATION_INDEXES, ...VERIFICATION_INDEXES])
```

Also: `RATE_LIMITS_INDEXES` (`nanosaas/rate-limit`) and `OAUTH_STATES_INDEXES` (`nanosaas/oauth`) are TTL indexes.

## Tests

`setMongoDBClientProvider(provider)` (`nanosaas/db`) replaces the MongoDB client that every repository uses, so the tests of your app can plug in a fake one. Call it with no argument to restore the default.

## A first flow

```ts
import { register, login } from 'nanosaas/authentication'

const session = await register({ payload: { email, password, firstName }, requestContext, ipAddress, rateLimit: true })
```

`register` creates the user, the personal organization of the user and a session. `requestContext` comes from the `x-client-context` header (see [HTTP](http.md) and [actor and request context](actor-and-context.md)) and fills language, timezone, country and currency.
