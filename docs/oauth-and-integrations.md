# OAuth and integrations

## OAuth

The state keeps the user and the **organization** that started the flow; when it completes, the organization and the permissions of the user are resolved again, so a person who left the organization in the middle links nothing.

One flow (authorization code with PKCE) for every provider and every purpose. `startAuthorization({ provider, payload: { purpose, service, returnPath }, actor })` answers `{ authorizationUrl }`; `completeAuthorization({ provider, code, state, error })` answers the URL to redirect to. The state is single use and lives 10 minutes (`MongoOAuthStateStore`, or your own `OAuthStateStore`).

Routes are yours; the callback must be `<apiBaseUrl>/oauth/<provider>/callback`.

- Provider: `GoogleOAuthProvider`, `MicrosoftOAuthProvider` `GitHubOAuthProvider` (client id and secret from `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` or the constructor). Extend `OAuth2Provider` and `oauthProviders.register()` for another. Pass `services` to add scopes of a new service to an existing provider.
- Service: what is asked of the provider (`login`, `gmail`, `gcalendar`, `gdrive`, `outlook`), each with its scopes and the required ones. The granted scopes are checked.
- Purpose: what happens with the result (`oauthPurposes.register(handler)` with `prepare`, `complete`, `failure`, `requiresUser`). `integration` and `login` are provided.

### Providers and services that only your app knows

The built in providers and services cover Google, Microsoft and GitHub. For any other platform (Slack, Grafana, an internal system of a customer) you do not need a change in nanosaas.

- `GenericOAuthProvider` is a provider configured with data: `provider`, `authorizationEndpoint`, `tokenEndpoint`, `clientId`, `clientSecret`, `services` (scopes and required scopes of each one) and, when the platform needs them, `authorizationParams` (for example `access_type` and `prompt` to receive a refresh token), `userInfoEndpoint` (when the token has no identity) and `claims` (the names of the fields of the account), `scopeParameter` (the name of the query parameter that carries the scopes, `scope` by default, `user_scope` for the user tokens of Slack) and `codeTokenPath` (where the answer of the code exchange keeps `access_token`, `refresh_token`, `expires_in` and `scope`, as a dotted path such as `authed_user`, the root by default; the refresh is always read from the root) and `tokenHeaders` (extra headers of the token requests, the code exchange and the refresh; `Accept: application/json` is always sent and can be overridden). Scopes of an answer may be separated by spaces or commas. The authorization code flow with PKCE and the refresh are the same as the other providers.
- `oauthProviders.setSource({ find })` and `integrationServices.setSource({ find, list })` tell nanosaas where to look when a provider or a service is not registered in code. The source is asked on every call, so an app that serves several tenants answers with the definitions of the tenant of the request (read them from the tenant context, never from a global). What is registered in code always wins over the source.

```ts
import { GenericOAuthProvider, oauthProviders } from 'nanosaas/oauth'
import { integrationServices } from 'nanosaas/integrations'

oauthProviders.setSource({
    find: async provider => {
        const settings = await settingsOfTenant(provider)

        return settings ? new GenericOAuthProvider(settings) : undefined
    },
})

integrationServices.setSource({
    find: async service => (await definitionsOfTenant()).find(definition => definition.service === service),
    list: async () => await definitionsOfTenant(),
})
```

A service definition is `{ service, kind, provider }`. `kind` is free text.

## Social login

`registerLoginPurpose({ appUrl, returnPath, localized, onPrepare, allowLogin, onRegistered, onLogin, redirectUrl })` (`nanosaas/authentication`) registers the `login` purpose. Start it with `startAuthorization({ provider: 'google', payload: { purpose: 'login', service: 'login' } })`, with no actor.

- The provider must give an `email` and say it is verified (`OAuthResult.emailVerified`). Google: the `email_verified` claim. Microsoft (outlook.com, hotmail and work accounts alike): verified for personal accounts, and for work or school accounts only when the optional claim `xms_edov` is enabled in the app registration. GitHub: the primary email, when GitHub marks it verified (the app needs the `user:email` scope, which the `login` service asks for), and only the `login` service exists; otherwise the redirect is `<base>/error?message=email_not_verified` and nothing is created or linked.
- A user with that email logs in; an unknown one is registered (random password, default preferences, personal organization) and `AuthEventType.USER_REGISTERED` is published, then `LOGIN_SUCCEEDED` with the `provider`.
- `allowLogin(input)` runs once the email is verified and before any user or session is created, for new and existing users. Answering `false` redirects to the error page with `OAuthFailure.NOT_ALLOWED` and creates nothing, so an app can accept only some email domains.
- `onLogin(input, user, registered)` runs after every successful login, for a new user (`registered` is `true`) and for one that already existed. `user` comes without the password and carries its `properties`. `onRegistered(input, user)` still runs only for new users. An error thrown by a hook stops the login, so handle your own failures inside it.
- `OAuthResult.picture` is the URL of the profile photo when the provider gives one, so an app can copy it as the avatar of the user. Google: the `picture` claim, except the default silhouette of an account without a photo. GitHub: the `avatar_url` of the account. Microsoft does not give a URL (the photo is a binary of Microsoft Graph that needs the `User.Read` scope), so `picture` stays empty.
- A refresh token from the provider is not needed and consent is not forced.
- By default it redirects to `<appUrl>/<language><returnPath ?? '/login'>/success#accessToken=..&refreshToken=..&expiresIn=..&refreshExpiresAt=..`; the fragment never reaches a server. Pass `redirectUrl(session, user, input)` to deliver the session another way (a cookie, a one time code).

## Integrations

`nanosaas/integrations`: the way the system reaches a platform on behalf of a person. An integration belongs to the person who connected it, never to an organization: any person connects, lists, updates, disconnects and uses their own with no permission, from any organization of theirs or from none, and nobody else can see or use it, not even an owner or an admin. What several people share (a key of the team, a connector) is the job of your app, not of an integration.

- `createIntegration`, `updateIntegration`, `getIntegration`, `listIntegrations`, `deleteIntegration`, `getIntegrationAccessToken`, `checkIntegrationCredentials`.
- The refresh token and the `apiKey` are stored encrypted by the repository (see [encryption](encryption.md)) and never leave it in a view; `getIntegrationAccessToken` exchanges it and marks the credentials `revoked` when the provider answers `invalid_grant`.
- Disconnecting is a soft delete that moves `handle` and `externalAccountId` to `deletedHandle` and `deletedExternalAccountId`, so the account can be linked again and a webhook of an orphan can still be stopped.
- `integrationServices.register({ service, kind, provider })` adds a service in code; the built in ones are `gmail`, `outlook`, `gcalendar`, `gdrive`. To add services from data, see [providers and services that only your app knows](#providers-and-services-that-only-your-app-knows).
- Rotating refresh tokens: when a refresh answers a new `refresh_token` (Microsoft, Slack with token rotation, GitHub with expiring tokens), it is saved and the next refresh uses it. A provider whose refresh tokens work only once needs that. If the new one cannot be saved, the access token is still answered and the error is reported.
- A provider that gives no refresh token is accepted when its access token does not expire (no `expires_in`, such as Slack without token rotation): the token is kept encrypted and answered as it is, never refreshed. A provider that gives no refresh token and an expiring token is still refused (`auth_error`).
- `getIntegrationAccessToken({ actor, id })` or `getIntegrationAccessToken({ actor, service })`. With `service` it finds the integration of the actor for that service. An OAuth integration is exchanged with its refresh token; an integration with an API key (`CredentialType.API_KEY`) answers the key as the `accessToken`, with no expiry and no call to a provider. It answers 404 when the person has not connected the service and 409 `INTEGRATION_REVOKED` when the provider refused the refresh token.
- `registerIntegrationPurpose({ appUrl, returnPath, localized, onPrepare, onCompleted })` registers the `integration` purpose and decides the redirect URLs (`<appUrl>/<language><returnPath>/success|error?service=..`). An account linked by another person is refused (`email_already_linked` or `account_already_linked`).
- Events: `IntegrationEventType.CREATED`, `UPDATED` (with `credentialsChanged`), `DELETED` (before the soft delete, so subscribers can still reach the provider). Create and update return the `requiredErrors` of the subscribers.

## Apps of the same service

`service` says what an integration is (`slack`, `gmail`). When your app has several OAuth apps for the same service (for example one Slack app per customer), `appId` says which one the connection came from: an opaque text that your app chooses, set when the integration is created and never changed. `listIntegrations({ service, appId })` narrows by it, `getIntegrationAccessToken({ actor, service, appId })` finds the connection of that app, and a person can have one connection per app. Without `appId` a lookup by service only finds the connections that have none. After upgrading a database that already has the index `service_1_externalAccountId_1`, drop it once `ensureIndexes` has created the unique index with `appId`.

The `appId` goes through the whole OAuth flow: pass it in the `payload` of `startAuthorization`, and your `oauthProviders.setSource({ find (provider, appId) })` answers the provider that has the client of that app (with an `appId` the source is the only one asked). The state keeps it, the callback finds the same provider again, the integration is created with it and the refresh of its access token uses it.
