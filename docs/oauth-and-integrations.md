# OAuth and integrations

## OAuth

The state keeps the user and the **organization** that started the flow; when it completes, the organization and the permissions of the user are resolved again, so a person who left the organization in the middle links nothing.

One flow (authorization code with PKCE) for every provider and every purpose. `startAuthorization({ provider, payload: { purpose, service, returnPath }, actor })` answers `{ authorizationUrl }`; `completeAuthorization({ provider, code, state, error })` answers the URL to redirect to. The state is single use and lives 10 minutes (`MongoOAuthStateStore`, or your own `OAuthStateStore`).

Routes are yours; the callback must be `<apiBaseUrl>/oauth/<provider>/callback`.

- Provider: `GoogleOAuthProvider`, `MicrosoftOAuthProvider` (client id and secret from `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET` or the constructor). Extend `OAuth2Provider` and `oauthProviders.register()` for another. Pass `services` to add scopes of a new service to an existing provider.
- Service: what is asked of the provider (`login`, `gmail`, `gcalendar`, `gdrive`, `outlook`), each with its scopes and the required ones. The granted scopes are checked.
- Purpose: what happens with the result (`oauthPurposes.register(handler)` with `prepare`, `complete`, `failure`, `requiresUser`). `integration` is provided; `login` (social login) is not implemented yet.

## Integrations

`nanosaas/integrations`: the way the system reaches a platform on behalf of an organization. Needs `integrations.read` to look and `integrations.manage` to connect, change, disconnect and get an access token.

- `createIntegration`, `updateIntegration`, `getIntegration`, `listIntegrations`, `deleteIntegration`, `getIntegrationAccessToken`, `checkIntegrationCredentials`.
- The refresh token and the `apiKey` are stored encrypted by the repository (see [encryption](encryption.md)) and never leave it in a view; `getIntegrationAccessToken` exchanges it and marks the credentials `revoked` when the provider answers `invalid_grant`.
- Disconnecting is a soft delete that moves `handle` and `externalAccountId` to `deletedHandle` and `deletedExternalAccountId`, so the account can be linked again and a webhook of an orphan can still be stopped.
- `integrationServices.register({ service, kind, provider })` adds a service; the built in ones are `gmail`, `outlook`, `gcalendar`, `gdrive`.
- `registerIntegrationPurpose({ appUrl, returnPath, localized, onPrepare, onCompleted })` registers the `integration` purpose and decides the redirect URLs (`<appUrl>/<language><returnPath>/success|error?service=..`). An account linked by another organization is refused (`email_already_linked` or `account_already_linked`).
- Events: `IntegrationEventType.CREATED`, `UPDATED` (with `credentialsChanged`), `DELETED` (before the soft delete, so subscribers can still reach the provider). Create and update return the `requiredErrors` of the subscribers.
