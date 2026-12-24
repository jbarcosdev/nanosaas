# Changelog

## 0.23.0

- `listApiKeys` answers every key, the revoked ones included, and each one has `status` (`ApiKeyStatus`: `active`, `expired` or `revoked`) and `revokedAt`. Before it left the revoked ones out: ask for `statuses: [ApiKeyStatus.ACTIVE, ApiKeyStatus.EXPIRED]` to keep that behavior.
- `BaseController` can accept API keys: `setApiKeyAccess({ allows, purpose })` of `nanosaas/http` says which requests may be authenticated with one. Without it nothing changes and a key answers 401.

## 0.22.1

- `updateMany` of `MongoRepository` increments `__v` of every document it changes, as `updateOne`, `softDelete` and `archiveOne` already did. Before, the version stayed behind, so a change made in bulk, such as marking notifications as seen or read, did not conflict with a client holding an older version.

## 0.22.0

- Notification channels are open: a channel is a string, `NotificationChannel` only names the built in ones, and any channel with a provider registered through `notificationChannels.register` (`telegram`, `slack`...) is valid. The provider receives the `properties` of the user in `recipient` and can answer `SKIPPED` with a `reason`. A delivery now answers `reason` instead of `error`, and a channel without a provider answers `SKIPPED` with the reason `no_provider`.
- A notification has `icon`, `actionLabel` and `deliveries` (the `channel`, `status` and `reason` of every channel it went through). The payload of `sendNotification` takes `icon`, `actionLabel` and `overrides`, a text of its own for each channel. The external channels are delivered first and the notification is stored once, with its `deliveries`.
- `sendNotifications` sends to many people at once (users loaded together, limited concurrency, notifications stored in batches) and answers one result per payload. `getNotification` reads one notification of the person.
- A type can be `mandatory`: it ignores mutes, switched off channels and switched off types. The built in `system` type is mandatory.
- The preferences of `preferences.notifications` are open and replace the fixed switches (`pushEnabled`, `emailEnabled`, `inAppEnabled`, `smsEnabled`, `whatsappEnabled`, now removed): `channels` (`enabled` and `mutedUntil` per channel), `mutedUntil` for every channel at once and `types` (the channels that the person switched off or on for each type). `in_app` is always stored and cannot be switched off or silenced. Names of types and channels are keys of the preferences, so they must not contain dots: use underscores.

## 0.21.0

- The preferences of a person for notifications live only in `preferences.notifications` of the user. The per type preferences and their collection were removed, and `NOTIFICATION_INDEXES` only has the index of the notifications.

## 0.20.0

- Notifications are seen and read apart: they have `seenAt` next to `readAt`. `countUnseenNotifications` and `markNotificationsSeen` serve the badge of an inbox (opening it marks everything as seen), while `countUnreadNotifications`, `markNotificationsRead` and the `unreadOnly` filter of `listNotifications` keep following what the person opened. `markNotificationsRead` also marks as seen. `NOTIFICATION_INDEXES` has a new index on `ownerId` and `seenAt`: run `ensureIndexes` again. Notifications stored before this version count as unseen.

## 0.19.0

- `preferences.notifications` of the user has three more switches, `inAppEnabled`, `smsEnabled` and `whatsappEnabled`, next to `pushEnabled` and `emailEnabled`. A channel whose switch is `false` is left out of every notification, and a switch that is not set means the channel is on.

## 0.18.0

- Notifications (`nanosaas/notifications`): the inbox of a person and the delivery of a message to its channels. `sendNotification` (trusted scope only) stores the notification for the `IN_APP` channel and hands it to the provider of every other `NotificationChannel` (`EMAIL`, `SMS`, `WHATSAPP`, `PUSH`), each one registered with `notificationChannels.register`, and answers the `NotificationDeliveryStatus` of each. Types are registered with `notificationTypes.register`, with their default channels. A person lists (`listNotifications`), counts the unread (`countUnreadNotifications`), marks as read (`markNotificationsRead`) and dismisses (`dismissNotification`, a soft delete) their own, and chooses per type and channel what they receive (`getNotificationPreferences`, `updateNotificationPreference`); the switches of `preferences.notifications` of the user are honored. `notifyOn` turns an event of the bus into one or many notifications. It publishes `NotificationEventType.CREATED` and `DELIVERY_FAILED`. `notificationConfig.retentionDays` expires them. Add `NOTIFICATION_INDEXES` to `ensureIndexes`. See [notifications](docs/notifications.md).

## 0.17.1

- The token requests of the OAuth providers (code exchange and refresh) send `Accept: application/json`, so platforms that answer form encoded by default, such as GitHub, return a readable token.
- `GenericOAuthProvider` accepts `tokenHeaders` to add or override headers of those requests.

## 0.17.0

- API keys (`nanosaas/api-keys`): long lived keys that a person creates for scripts, tools and integrations, with the brand of your app as prefix (`apiKeyPrefix`, by default the `appName`). `issueApiKey` answers the key once and stores its hash, with an optional expiration, purpose and `resourceId`; `verifyApiKey`, `isApiKey`, `listApiKeys`, `revokeApiKey` and `revokeApiKeys` cover the rest. `apiKeyPurposes.register` sets the limit per person and `assertAllowed`, to restrict them to a plan. Add `API_KEY_INDEXES` to `ensureIndexes`. See [API keys](docs/api-keys.md).

## 0.16.1

- `iso-data` 0.2.1.
- Published from a job apart from the tests, so that only the publish step can publish.

## 0.16.0

- The minimum Node version is now 24.
- `iso-data` 0.2.0.

## 0.15.0

- Users that live in another system: the user has an `externalId` (unique when present, never writable by a client). `syncExternalUser` creates or updates the user from the profile that your product sends, without a password. With a `placeholderDomain` the email is optional: a person without one, or whose email belongs to another account, gets a placeholder address and the real one is kept in `properties.contactEmail`. `getUserByExternalId` finds the user and `startUserSession` issues the tokens from a trusted flow. Add the new index of `USER_INDEXES` with `ensureIndexes`. See [external users](docs/users-and-authentication.md#external-users).
- `register` refuses an email that ends in `.invalid`, the reserved domain of the placeholders.
- `login` answers the same 401 for an account without a password.

## 0.14.1

- `listOrganizationMembers` and `listGroupMembers` answer the `avatarUrl` of each member, next to the email and the name.

## 0.14.0

- Verifications (`nanosaas/verifications`): a code or a link that proves a person controls an email, a phone or an account before an action, such as changing a password, deleting an account, verifying a phone or resetting a password from a mobile app. `issueVerification` creates it and answers the secret once, `confirmVerification` checks it and consumes it, and `purgeVerifications` deletes the old records. nanosaas never sends anything: your app delivers the secret by email, SMS, WhatsApp or a call. Purposes are open (`verificationPurposes.register`), each with its own format, lifetime, code length, maximum attempts and issue limit. Only the hash is stored, a record is never deleted when it expires or is used, and `VERIFICATION_INDEXES` has the indexes (add them to `ensureIndexes`). See [verifications](docs/verifications.md).
- The `origin` of a user is an open text again in the documentation: `UserOrigin` only names `form`, and a social login stores the identifier of whichever provider you registered.

## 0.13.0

- The user has an `origin`: how the account was created. `register` stores `UserOrigin.FORM` and a social login that creates the account stores the provider (`google`, `microsoft`, `github` or the name of the provider that you registered). It is set once and never changes, it is not writable through `register` or `updateUser`, and the users that existed before have none. See [origin](docs/users-and-authentication.md#origin).

## 0.12.0

- `MongoRepository` has a second way to work with organizations, `organizationContext: true | { unassigned?: boolean }`, for the resources that belong to a person but live inside an organization (the chats and automations of someone who is in several companies). Next to the owner condition it asks for `organizationId` to be the active organization of the actor or empty (`unassigned: false` leaves out the empty ones), it adds nothing when the actor has no active organization, and it writes the active organization when it creates, ignoring the one that the client sends. It is a setting of each repository and cannot be mixed with `tenant: true`. Nothing changes for the repositories that do not set it. See [organization as a context](docs/conventions.md#organization-as-a-context).

## 0.11.0

- `setOrganizationAvatar` and `removeOrganizationAvatar` also run from a trusted `scope`, with no person involved, as `removeMember` and the invitations already do. An organization that an app sets up for its customers has no members, so nobody had the permission to give it a logo. From a trusted flow they answer the `OrganizationRecord`, and the url is validated as before (https only). Called by a person they behave as always.

## 0.10.0

- Providers that differ from the usual OAuth 2 can be described with data: `GenericOAuthProvider` takes `scopeParameter` (the query parameter that carries the scopes, `scope` by default) and `codeTokenPath` (the dotted path in the answer of the code exchange where the tokens live, the root by default). Slack, which asks for `user_scope` and answers the user token inside `authed_user`, is the first case. `OAuth2Provider` has the matching protected hooks, `scopeParameter`, `tokensOfCode` and `scopesOf`, for a provider that needs more than data. With none of them set nothing changes.
- The scopes an answer grants are split on spaces and commas, since Slack separates them with commas.

## 0.9.0

- A refresh token that the provider rotates is kept: when a refresh answers a new `refresh_token`, `getIntegrationAccessToken` saves it (`RefreshedToken` has `refreshToken`, and `OAuth2Provider` reads it), so the next refresh uses it. Providers whose refresh tokens work only once, such as Slack with token rotation, failed on the second refresh before. If saving fails the access token is still answered and the error is reported, as the clients of Gmail and Outlook of sofi did.
- A connection that has no refresh token is accepted when the token does not expire: the callback of an integration used to refuse any provider answer without `refresh_token`, and now it refuses it only when the access token also expires (`expires_in`). The token is kept encrypted in `credentials.accessToken` and `getIntegrationAccessToken` answers it as it is, with no call to the provider. It is what Slack gives when token rotation is off, and what the tokens of a GitHub OAuth app that do not expire are. A reconnection that now brings a refresh token wins over an old `accessToken`.

## 0.8.0

- Breaking: an integration belongs to the person who connected it, never to an organization. It carries no `organizationId`, any person connects, lists, updates, disconnects and uses their own with no permission, from any organization of theirs or from none, and nobody else sees it, not even an owner or an admin. An account that another person already linked is refused (`email_already_linked` or `account_already_linked`). Integrations stored with an `organizationId` keep working for the person that connected them, in any organization.
- Removed: `IntegrationOwnership`, the `ownership` of a service definition, the permissions `integrations.read` and `integrations.manage` (take them out of your roles), the `organizationId` of the integration events and the index `(organizationId, service)` of `INTEGRATION_INDEXES`. What several people share, such as a key of the team, is not an integration anymore: keep it in your app.
- Sharing (`nanosaas/sharing`): `sharedWith` is a list of `{ type, id, permission }` where `type` is `user`, `group` or `organization` and `permission` is `read`, `write` or `manage` (the old `{ userId, permission }` is not read anymore: run `migrateLegacyShares(db, collections)` once, which rewrites it and can be repeated). A repository created with `sharing: true` lets a scope that carries a viewer (`withViewer(scope, actor)`) read and write the records of the person plus the ones shared with them, by the permission that its kind needs; without a viewer nothing changes. `shareRecord`, `unshareRecord` and `listShares` change and read who has access (`manage` is needed, and only an organization or group the person is in can be a recipient), the highest permission among the shares that reach a person counts, and `sharingIndexes(collection)` has the index. Not included: sharing with everybody who is signed in or with anybody who has a link.

## 0.7.0

- Origin of an organization: `source` (a text that your app defines, such as the panel or an API), `externalId` (the id of the customer in the system that created it, unique) and `domains` (the email domains that belong to it, each one to a single organization), plus `source` in the membership and in `MemberView` (how the person joined). The people of an organization cannot write them, only a trusted flow can, and `cleanDomains` and `domainOfEmail` are in the helpers. `ORGANIZATION_INDEXES` has the unique indexes of `externalId` and `domains`, which `ensureIndexes` creates.
- Organizations without an owner: `createManagedOrganization`, `getManagedOrganization`, `listManagedOrganizations`, `updateManagedOrganization` and `deleteManagedOrganization` (`nanosaas/organizations`) are for a trusted `scope` only (403 for anyone else). An app that serves people who are not the owner of anything, such as the users of an agent, creates the organizations of its customers from its own admin. The organization has no members and no `ownerId`; `createdBy` says who created it. They answer `OrganizationRecord`, with no role of the person, and the update changes the name, `externalId` and `domains` (a `null` clears them). A repeated `externalId` or domain answers 409 (`EXTERNAL_ID_TAKEN`, `DOMAIN_TAKEN`) and deleting publishes `OrganizationEventType.DELETED` first, then removes members and invitations. An organization with a `source` cannot be renamed or deleted by its own people (409 `ORGANIZATION_MANAGED`). `listOrganizationMembers` also runs from a trusted `scope`.
- Members and invitations from a trusted flow: `removeMember`, `changeMemberRole`, `assignMemberRoles`, `createInvitation` (with `createdBy`, and without an actor no email is sent in the name of anybody), `listInvitations` and `revokeInvitation` accept a trusted `scope` instead of a person, and `addOrganizationMember` takes `payload.source` from it, which is kept in the membership. `acceptInvitation` marks the membership with `MembershipSource.INVITATION`. `acceptPendingInvitations({ scope, userId, email })` joins a person to every organization that invited their email, once, and answers the organizations it joined: call it after a login whose email is verified. `findOrganizationByDomain({ scope, domain })` answers the organization of a domain, and `cleanDomains` and `domainOfEmail` are exported.
- `appId` in an integration: an optional text that says which app, among the ones of the same `service`, the connection belongs to. `service` keeps saying what it is (`slack`, `gmail`) and `appId` says which OAuth app or configuration made the connection, so a person can have two Slack connections that come from two Slack apps. Without `appId` everything works as before. It is written when the integration is created and never changes, `listIntegrations` narrows by `appId`, `getIntegrationAccessToken({ service, appId })` looks for the connection of that app (without `appId` it looks for the ones that have none), the lookups of the same account and handle are per app, and the events carry it. `INTEGRATION_INDEXES` has the index `(ownerId, service, appId)` and the unique `(service, appId, externalAccountId)`: in a database that already has the index `service_1_externalAccountId_1`, drop it after `ensureIndexes`, or the same account cannot be connected through two apps.
- Apps in the OAuth flow: `startAuthorization` takes `payload.appId`, which the state remembers, `OAuthProviderRegistry.find(provider, appId)` and `OAuthProviderSource.find(provider, appId)` ask the source for the provider of that app (with an `appId` the source answers alone, so the client of another app is never used by mistake), and the callback uses the `appId` of the state. `AuthorizationRequest.appId` reaches `prepare` (the login hint looks only at the connections of that app), the integration that the purpose creates carries it, and the refresh of the access token uses the provider of the `appId` of the integration. The callback reads the state before it looks for the provider, so it needs the `appId`; an invalid state with an unknown provider still answers 404.
- `listOrganizations` no longer creates a personal organization when `personalOrganization` is off, as `register` and the social login already did. The users of a tenant who belong only to the organizations that the app set up for them keep it that way.
## 0.6.1

- The social login keeps the situation (timezone and locale) of the request that starts it and uses it when the callback of the provider arrives, which carries none. A user created by the callback gets the language, timezone, country and currency of their browser, instead of only the default language. A situation that the callback does bring wins.

## 0.6.0

- The lifetime of the tokens is a setting: `configure({ accessTokenTtlSeconds, refreshTokenTtlDays, refreshTokenMaxAgeDays })`, the variables `<PREFIX>_ACCESS_TOKEN_TTL_SECONDS`, `<PREFIX>_REFRESH_TOKEN_TTL_DAYS` and `<PREFIX>_REFRESH_TOKEN_MAX_AGE_DAYS`, or a tenant context. The defaults do not change (one hour, 30 days and 90 days) and an admin session is never longer than the regular one. A value that is not a number greater than zero throws when it is read. `authConfig` keeps its fields as read only getters, so code that assigned to `authConfig.accessTokenTtlSeconds` has to use `configure`. A short access token (5 to 15 minutes) narrows the time in which a revoked or disabled person can still use a token that was already issued, see [how long a session lasts](docs/users-and-authentication.md#how-long-a-session-lasts).
- Disabled accounts: `disableUser` and `enableUser` (`nanosaas/users`) set and clear `User.disabledAt`, for a platform admin or a trusted `scope`. A disabled user cannot log in (403 `ErrorMessage.ACCOUNT_DISABLED`, answered only after a right password), `refreshSession` refuses the token and revokes the session, and the social login redirects with `OAuthFailure.ACCOUNT_DISABLED`. `disabledAt` is not writable by the user through `register` or `updateUser`, and `ActorProfile.disabledAt` lets code that runs for the user without a request, such as a scheduler, skip a disabled one. Access tokens already issued work until they expire, see [disabling an account](docs/users-and-authentication.md#disabling-an-account).

## 0.5.0

- Groups: `nanosaas/groups`, named sets of the members of an organization (marketing, finance, sales). A person can belong to many groups of the organization. `createGroup`, `listGroups`, `getGroup`, `updateGroup`, `deleteGroup`, `listGroupMembers`, `addGroupMember`, `removeGroupMember`, `listGroupsOfUser` and `removeUserGroups`; only members of the organization can join a group, names are unique per organization (case insensitive, 409 `GROUP_NAME_TAKEN`) and `GroupEventType` events are published. See [groups](docs/groups.md).
- `Permission.GROUPS_READ` (`groups.read`) and `Permission.GROUPS_MANAGE` (`groups.manage`): owners and admins have both, a plain member has none and reads their own groups with `listGroupsOfUser`.
- Services and providers that your app defines: `integrationServices.setSource({ find, list })` and `oauthProviders.setSource({ find })` are asked when a service or a provider is not registered in code, on every call, so an app that serves several tenants answers with the definitions of the tenant of the request. The services and providers of the code win. `GenericOAuthProvider` is a provider configured with data (endpoints, client, scopes of each service, extra authorization parameters, user info endpoint and the names of the claims), so a new platform needs no class. `integrationServices.resolve`, `list`, `servicesByKind` and `siblings` are the asynchronous versions of the lookups, and `OAuthProviderRegistry.find` is the one of the providers. `Integration.fromJSON` no longer checks the service (`createIntegration` does, against the code and the source).
- Integrations that belong to a person: a service definition has `ownership` (`IntegrationOwnership.ORGANIZATION` by default, or `USER`). Any member connects, lists, updates and disconnects their own integration of a personal service without `integrations.read` or `integrations.manage`, and nobody else can see or use it, admins included. Integrations of the organization keep their permissions. The listing without a `service` filter returns the own integrations of personal services, plus the ones of the organization for who can read them.
- `getIntegrationAccessToken` takes `service` as an alternative to `id` (for personal services) and answers the key of an integration with an API key as the `accessToken`.
- `addOrganizationMember` (`nanosaas/organizations`) adds an existing user to an organization with no invitation, from a person with `members.manage` or from a trusted flow. `OrganizationRepository.addMember` answers whether it added the member.
- `registerLoginPurpose` takes `allowLogin(input)`, run before any user or session is created; answering `false` redirects to the error page with `OAuthFailure.NOT_ALLOWED`.
- `registerGroupSubscribers` removes the groups of a member that leaves an organization and the groups of an organization that is deleted. `GROUP_INDEXES` are the specs for `ensureIndexes`, and `Collection.GROUPS` and `Collection.GROUP_MEMBERSHIPS` are the new collections.

## 0.4.0

- Avatar of the user and of the organization: `avatarUrl` is a field of `User` and `Organization` (an https URL of up to 2048 characters) and `OrganizationView` carries it. `setUserAvatar` and `removeUserAvatar` (`nanosaas/users`) change it for the user themselves, or for a trusted flow with a `scope`; `setOrganizationAvatar` and `removeOrganizationAvatar` (`nanosaas/organizations`) need `organization.update`. `updateUser` and `updateOrganization` never write it. `ErrorMessage.INVALID_AVATAR_URL`, and `cleanAvatarUrl` in `@common/helpers`.
- `OrganizationRepository.update` takes an optional `unset`.

## 0.3.0

- `OAuthResult.picture`: the URL of the profile photo that the provider gives, filled by Google (the `picture` claim, ignoring the default silhouette of an account without a photo) and GitHub (`avatar_url`). Microsoft leaves it empty because its photo is a binary of Microsoft Graph.
- `registerLoginPurpose` takes `onLogin(input, user, registered)`, called after every successful social login for new and existing users (`user` without the password, with its `properties`). `onRegistered` keeps running only for new users.

## 0.2.1

- The package is published from GitHub Actions with npm provenance, so each version links to the commit and the workflow that built it.

## 0.2.0

- Social login: `registerLoginPurpose` (`nanosaas/authentication`) registers the `login` OAuth purpose. It logs in the user of a verified email or registers a new one with its personal organization, and redirects with the session. See [OAuth](docs/oauth-and-integrations.md).
- Social login with Microsoft (outlook.com, hotmail and work accounts) and GitHub: new `GitHubOAuthProvider` (`GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `OAuthProvider.GITHUB`), registered by default. The Microsoft `login` service no longer asks for `offline_access` or `User.Read`.
- `OAuthResult.email` and `emailVerified`, filled by the three providers. The login purpose uses `email`, not `handle`; `OAuthFailure.EMAIL_NOT_VERIFIED`; `OAuthPurposeHandler.requiresRefreshToken` (default `true`, `false` for login); `AuthEventPayload.provider`.
- `GoogleOAuthProvider` no longer asks for offline access and consent in the `login` service.

## 0.1.0

First stable release. It carries what was added since beta.5 and removes the names that were deprecated during the betas, so the API starts clean.

- `changePassword` can ask for the current password (`requireCurrentPassword: true` and `currentPassword`): 400 `CURRENT_PASSWORD_REQUIRED` or `INVALID_CURRENT_PASSWORD`, and with `rateLimit: true` the wrong attempts are limited by account (`RateLimitScope.CHANGE_PASSWORD_ACCOUNT`, 5 in 15 minutes, then 429).
- `AuthEventType.PASSWORD_CHANGED` (a password was changed, by the user or by a reset) and `PASSWORD_CHANGE_FAILED` (a wrong current password, with `locked`).
- `updateUser` takes `unset`, a list of paths to remove (`['lastName', 'preferences.timezone']`). `email`, `password` and `_id` cannot be removed, and the paths that a client cannot write are ignored.
- **Breaking.** The old names are gone: the parameters `currentUser` and `currentSession` (functions of the modules and use cases), `ctx.currentUser` and `ctx.currentSession` in the routes, `CurrentUser`, `CurrentSession`, `readCurrentSession` and `normalizeParams`. Use `actor`, `requestContext`, `Actor`, `RequestContext`, `readRequestContext` and `profileOf`. The flat format that older clients send in `x-current-session` is still read, and `CurrentSessionProps` is now `LegacyClientContext`.
- `ErrorMessage.CURRENT_PASSWORD_REQUIRED`, `INVALID_CURRENT_PASSWORD` and `FIELD_CANNOT_BE_REMOVED`, and `UserRepository.findByIdWithPassword`.

## 0.1.0-beta.5

- One copy of the libraries: an app that uses `nanosaas` does not list them. `nanosaas/db` exports `ObjectId` and the types `Db`, `Document`, `IndexDescription`, `AnyBulkWriteOperation` and `MongoCollection` (the `Collection` of the driver). `nanosaas/common` exports `getCountry`, `getCurrency`, `getLanguage` and `getTimezone` (country, currency, language and timezone data). `nanosaas/authentication` exports `jwt` (the `jsonwebtoken` that signs the tokens, for the tokens of other issuers), and its types come with the package.
- `BaseEntity.toEnum` takes any string as the error message, not only a member of `ErrorMessage`, so an app can answer with its own messages.
- `nanosaas/users` exports the value objects of the user (`UserPassword`, `UserEmail`, `UserCountry`, `UserCurrency`, `UserLanguage`, `UserTimezone` and the preference classes).

## 0.1.0-beta.4

- `HttpRequest.rawBody`: the body as it arrived, decoded from base 64 when needed, next to the parsed `body`. A webhook that verifies a signature needs the exact bytes.
- `ORGANIZATION_INDEXES`, `BILLING_INDEXES`, `INTEGRATION_INDEXES` and `ACTIVITY_INDEXES` are typed as `IndexSpec[]`, so they go straight into `ensureIndexes` without a cast.

## 0.1.0-beta.3

- `setMongoDBClientProvider` (`nanosaas/db`): replaces the MongoDB client that every repository uses, so the tests of an app can plug in a fake client. Call it with no argument to restore the default.

## 0.1.0-beta.2

- `personalOrganization` setting (`configure`, or `<PREFIX>_PERSONAL_ORGANIZATION=false` in the environment or in a tenant context). When off, `register` creates only the user. For databases whose users are not members of an organization, like the end users of a tenant.

## 0.1.0-beta.0

Architecture decisions taken before the first publication: organizations first (every user has a personal organization and tenant data always has `organizationId`), email as the only identity of the core, neutral billing names (`platform`, `externalId`), open registries for platforms, roles, services and activity types, enums for statuses, error messages and collections, `payload` for the body in every function, signing keys with `kid` and access tokens without personal data, and an extension registry plus a `properties` bag in every entity.

### Added

- Core: scoped `MongoRepository` (soft delete, archive, optimistic locking, tenant mode), `Scope` with organizations, `BaseEntity`, `BaseUseCase`, error reporter, logger and secret manager.
- Users and authentication: create, update and delete users, login with rate limit, register, refresh with token families, logout, password recover and reset, revoked tokens.
- Organizations: memberships, roles (owner, admin, member), invitations, personal organization for every user.
- Billing: billing accounts per organization or per resource (a PaaS bills each resource apart), ledger, subscriptions that hang from the account, entitlement and plan per account, checkout that carries the `billingId` and a webhook that creates the subscription from it, `BillingProvider` port with a Polar adapter.
- `collectionPrefix` (empty by default): a prefix for the collections of the package when the solution shares its database; never for the collections of the app. All the collections keep one standard name, and the unused `x-client-ip` header was removed.
- Brand of the solution: `configure({ appName })` gives the prefix of the variables (`MYAPP_DB_URI`), the default database, the issuer of the tokens, the `source` of the error reports and the `appName` of the MongoDB connection; `NANOSAAS_` and `nanosaas` by default, each one can be overridden (`envPrefix`, `dbName`, `tokenIssuer`).
- `localeOf`: country, language and currency (with names) of the IANA timezone of the request context, for the screens before there is a user.
- OAuth2 with PKCE for Google and Microsoft, open registries of providers and purposes, and integrations with encrypted refresh tokens and access token refresh.
- HTTP layer (`BaseController`, Lambda adapter), event bus, rate limiter.
- Extensions: `registerUserExtension` (root or preferences) and the equivalent for organizations, memberships, integrations, billing accounts, subscriptions and activities, with the paths the client cannot write, typed through `<Entity>ExtensionValues` and `<Entity>ExtensionProps`, plus a `properties` bag that only trusted scopes write. Unknown preferences stay as properties of `UserPreferences`.
- Actor: an immutable `Actor` built from the claims of the token without reading the database, with `withOrganization` and `withProfile`; the routes read one membership (cached 30 s, `membershipCacheTtlSeconds`) instead of four documents, and nothing for routes that need no organization. `profileOf` reads the profile only where a use case needs it.
- Request context: `RequestContext` with three parts (`client`, `situation`, `request`) of different trust, read from `x-client-context`. `buildUserContext` joins the stored preferences with the situation of the call for agents. Activities keep it in `context`.
- Client context: `readRequestContext` reads `x-client-context` into `RouteContext.requestContext`. `register` fills language, timezone, country and currency from it (`withDefaultPreferences`, `supportedLanguages` and `defaultLanguage` in `configure`).
- Roles and permissions: a permission catalog (`Permission`, `permissions.register`), base roles plus roles of the product (`defineRole`), `roles` in the membership (`assignMemberRoles`, invitations with roles, nobody grants what they lack), effective permissions in the actor and in the organization views, `Scope.allow`, `Scope.self`, `can` in HTTP routes, and delegated tokens with scopes (`issueDelegatedToken`, `verifyDelegatedToken`) for control planes that administer isolated tenants. Billing, integrations, activities and the organization itself are checked by permission; a plain member only sees the organization and its members.
- `Scope.asAdmin(user, { organizationId })` limits the scope of an operator to one organization in the repositories that have organizations. An admin of an organization is only that: tests prove that the same user is admin in A, plain member in B, and cannot use A to act on B.
- One encryption scheme (`ENC:v2:<key id>:<data>`): AES-256-GCM with a key derived per value with HKDF from a random master key, the context of the value as authenticated data so a value only opens where it was made, key ids for rotation (`<PREFIX>_ENCRYPTION_KEY_V<N>`), strict reading, a `reencrypt` job and `encrypted` fields in `MongoRepository` (integrations encrypt `refreshToken` and `apiKey`). `runWithConfigs` takes the id of the tenant, and `runWithTenant(tenantId, configs, fn)` is the short form (see `docs/tenants.md`). The `SecretManager` was simplified: plain settings pass, `ENC:v2` values are decrypted with their name and tenant.
- `RoleSource` (`setRoleSource`) and `MembershipStore` (`setMembershipStore`) are interfaces with the code catalog and the in memory cache as defaults, so roles that each organization defines and a shared cache can be plugged in later without breaking the callers.
- The public `register` removes the control fields, the role, `properties` and the paths that an extension protects from the payload before creating the user, which it does with a trusted scope.
- Plans: `plans.configure` (plans with limits, default plan, trial), `resolvePlan`, `checkLimit` and `assertLimit` (402 `{{need_to_upgrade_subscription}}`) with a counter per resource.
- Activities: `trackActivity`, `listActivities`, a registry of activity types, optional retention and `subscribeActivityTracking`, which records the events of auth, organizations, integrations and billing.
