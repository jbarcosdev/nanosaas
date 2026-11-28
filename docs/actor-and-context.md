# Actor and request context

Two objects travel with every call, and they answer different questions.

## Actor: who is acting

`Actor` is an immutable, plain object: the user id, the session id, and, once resolved, the active organization with the base role, the roles of the product and the effective permissions. It has `can(...)` and `isAdmin()`.

- It is built from the claims of the access token, **without reading the database** (`Actor.fromClaims`).
- Adding the organization gives a new actor (`withOrganization`), and adding the profile too (`withProfile`). Nothing is mutated.
- The profile (email, name, preferences, `createdAt`) is not in the token on purpose: a JWT is not encrypted and it would be stale until it expires. A use case that needs it calls `profileOf(actor)`, which uses the profile of the actor when it has one and reads it once when it does not.
- `isAdmin()` is true only when the profile says the user is a platform operator, so a route that checks it must use `loadUser`.

The data plane of a product (an agent that serves each person their own data) needs nothing else: the repository filters by the owner and the actor only has to carry the user id. The permissions of an organization are checked, with a read of the membership, only in the routes that ask for them (`can`, `org`).

### What a request reads

| Route | Reads |
|---|---|
| none of `loadUser`, `org`, `can` | nothing, only the token is verified |
| `loadUser` | the user, once |
| `can` or `org` with the organization sent (`{orgId}` or `x-organization-id`) | one membership |
| `can` or `org` without it | one membership (the oldest of the user) |

Memberships are cached in memory for 30 seconds (`configure({ membershipCacheTtlSeconds })`, `0` turns it off). The cache is cleared on every change of roles, members or organizations made by the same process; another process (another warm Lambda) can answer with the old roles for at most that time. Writes that depend on a role (assigning roles, inviting) never use the cache. The cache is a `MembershipStore` (`get`, `set`, `invalidateUser`, `invalidateOrganization`, `clear`, all asynchronous). The default one is in memory (`membershipCache`); to share it between processes, give your own store (Redis, KV) with `setMembershipStore`.

## Request context: where the call comes from

`RequestContext` describes where the call comes from. It has three parts with different trust:

| Part | Content | Who says it | Use it for |
|---|---|---|---|
| `client` | type, environment, app (id, name, version), device | the client | feature flags by version or OS, compatibility, metrics |
| `situation` | timezone, country, locale, theme | the client, **at that moment** | a hint for the language of a response before there is a user; seeding the preferences when registering; what the agent should know about where the person is now |
| `request` | id, method, path, ip, user agent | the server | rate limits, audit, anything that needs to be trusted |

The client sends `client` and `situation` as JSON in `x-client-context`. The server writes `request` and ignores whatever the client puts there.

`situation` is not the preferences of the user. A person who lives in New York and is travelling in Dubai has New York in their stored preferences and Dubai in the situation. Reports, emails, notifications and billing use the stored preferences. Never use the situation, nor the country derived from its timezone, for a business decision, taxes or compliance.

### The locale of the place

`localeOf(requestContext)` (it also takes the situation or an IANA identifier) answers the country, language and currency of the country of the IANA timezone, each with `isoCode`, `name` and `localName` (the currency also has its `symbol`, and the result the offset of the timezone). IANA identifiers belong to one country (`America/Bogota`, `America/Guayaquil`, `America/Argentina/Buenos_Aires`), unlike the UTC offset that many countries share, so the country is a good suggestion for the screen before the user exists: the currency, the language and the country to propose. When the timezone is missing or does not exist the country is empty (`isoCode: ''`) and there is no language or currency. The route that serves it (`GET /locale`) is the app's; it calls the function. It is still where the person is, not where they live: once there are preferences, they win.

The two meet in one place, an agent that has to answer with the right currency, price or flight: `buildUserContext(preferences, situation)` returns `{ home, now, away }` with the stored preferences, the local time and place of the call and whether the person is away from home. Turning that into text for a prompt is up to the product.

The activities keep a snapshot of the three parts in their `context` field.
