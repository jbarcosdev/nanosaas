# Conventions

## Organizations first

Every user has a personal organization (created on `register`, or the first time `listOrganizations` runs). Every tenant document carries `organizationId`, and a repository created with `tenant: true` refuses any scope without an organization (400 `ORGANIZATION_REQUIRED`). A product without organizations in its UI simply never shows them: the user works in the personal one.

`ownerId` is who created or owns the document inside the organization; the visibility rule is the organization, not the owner.

## Organization as a context

`tenant: true` is for documents that the organization owns: every member sees them and the owner does not matter. A product whose resources belong to a person, but that works inside one organization at a time (the chats of someone who is in two companies), uses `organizationContext: true` instead, and never both:

- The owner condition stays. A document is only reached by who owns it (or by who it is shared with, with `sharing: true`).
- When the actor has an active organization (`resolveOrganization`, or the routes with `org`), the repository also asks for `organizationId` to be that organization **or empty**. `organizationContext: { unassigned: false }` leaves out the documents that have no organization.
- Without an active organization nothing is added and nothing fails, so a person who belongs to none, or an actor that has not chosen one, sees everything of their own.
- `createOne` and `createMany` write `organizationId` from the active organization and ignore the one the client sends. A trusted scope without organization writes what its payload says, and `Scope.asAdmin(user, { organizationId })` is filtered like a person.

It is a setting of each repository, so collections that must not be split by organization (the users, who can be in several, the memberships, the integrations of a person) stay as they are.

## Scope

Every repository method takes a `Scope`:

- `Scope.canView(user)`, `Scope.canEdit(user)`: any member of the active organization, for data that every member can use.
- `Scope.allow(user, ...permissions)`: the user must have every permission in the active organization. This is the one to use for anything with a rule (billing, your own resources). See [roles and permissions](permissions.md).
- `Scope.canManage(user)`: owner or admin by base role (kept for simple apps).
- `Scope.self(user)`: the user acting on their own account, whatever organization is active.
- `Scope.asAdmin(user)`: trusted, for the whole tenant. A platform operator (`UserRole.ADMIN`) or the actor of a delegated token. `Scope.asAdmin(user, { organizationId })` is the same but only sees and writes that organization.
- `Scope.system(reason)`: no user (webhooks, jobs), trusted, reason required.

The active organization is added to the actor (`actor.withOrganization(id, role, roles)`) by the routes with `org` or `can`, or by `resolveOrganization`. Control fields (`ownerId`, `organizationId`, `createdAt`, `deletedAt`...) are stamped from the scope and stripped from client payloads.

## Params of use cases and functions

- `payload`: the body, what the client sends.
- Flat params: identifiers (`id`, `organizationId`, `userId`), query filters (`kind`, `type`) and `options` (pagination).
- `actor`, `requestContext` and `scope` come from the caller. See [actor and request context](actor-and-context.md).

## Errors and enums

Errors are `HttpError` with a `HttpStatus` and an `ErrorMessage` (both exported from `nanosaas/common`). Messages are `{{codes}}` for your i18n layer. Fixed sets are enums (`Collection`, `OrgRole`, `ActivityType`, event types...). Where an app must add values, there is a registry that starts with the built in enum: `integrationServices`, `oauthProviders`, `oauthPurposes`, `activityTypes`, `billingPlatforms`, `userRoles`.

## Events

Modules do not alert or call analytics: they publish on `eventBus` (`AuthEventType`, `OrganizationEventType`, `IntegrationEventType`, `BillingEventType`, `OAuthEventType`). Subscribers registered with `{ required: true }` make the publisher fail when they fail; the others only report. The bus is in process.

## Names that are not configurable

The names of the collections (only a prefix), the custom headers (`x-organization-id` and `x-client-context`), the format of the encrypted values (`ENC:v2:<key id>:...`), the codes of the errors, the names of the events and the `audience` of the tokens are the same in every product on purpose: they are a contract with the clients and the data, not the brand. The brand (`appName`) decides the environment variables, the default database, the issuer, the source of the error reports and the name of the connection.

## Tokens

Access tokens are JWT HS256 with `iss` (your `tokenIssuer`), `aud` `session`, `sub` the user id, `sid` the session family and a `kid` (`v<n>`). They carry no personal data.

## One copy of the libraries

`nanosaas` carries the libraries it is built on (the MongoDB driver, JSON Web Tokens, password hashing, the logger, the country and timezone data), so an app that uses it does not list them and never ends up with two versions of the driver, where `instanceof ObjectId` fails without a word. Import what you need from `nanosaas`:

- `nanosaas/db`: `ObjectId`, and the types `Db`, `Document`, `IndexDescription`, `AnyBulkWriteOperation` and `MongoCollection`. Connect with `getMongoDBClient`, or with `MongoClient` of `nanosaas/db` for a URI that is not the one of `configure`.
- `nanosaas/common`: `getCountry`, `getCurrency`, `getLanguage` and `getTimezone`, and the logger.
- `nanosaas/authentication`: `jwt`, for the tokens of other issuers (a provider that signs its own). For your own tokens use `signToken` and `verifyToken`.
- `nanosaas/users`: `UserPassword` and the other value objects of the user.
