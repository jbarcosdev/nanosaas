# nanosaas

[![npm](https://img.shields.io/npm/v/nanosaas)](https://www.npmjs.com/package/nanosaas)
[![license](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)
[![node](https://img.shields.io/badge/node-%3E%3D22-green)](package.json)

The core of a multitenant SaaS backend, as a package. Users, authentication, organizations, billing, OAuth integrations, plans and activity tracking for Node, TypeScript and MongoDB, exposed as ready to use functions.

Every SaaS starts by rewriting the same base: accounts, sessions, teams, roles, subscriptions. nanosaas is that base, built **organization first**, so the day you need teams you do not need a migration.

> **Status: 0.x.** The API can still change before 1.0. Pin the version and read the [changelog](CHANGELOG.md) when you upgrade.

## Features

- **Users and authentication.** Register, login with rate limiting, short lived access tokens, rotating refresh tokens with reuse detection, password recovery, session revocation, signing keys with rotation.
- **Organizations.** Every user gets a personal organization. Memberships, invitations, base roles (owner, admin, member) plus roles of your own product.
- **Roles and permissions.** Code checks permissions, roles are sets of permissions, and nobody can grant a permission they do not have.
- **A scoped repository.** One `MongoRepository` where every call takes a `Scope`: tenant filtering, ownership fields stamped by the server, soft delete, optimistic locking and encrypted fields.
- **Billing.** Accounts per organization or per resource, an idempotent ledger, subscriptions, entitlements, checkout and webhooks behind a provider port (a Polar adapter is included).
- **Plans and limits.** Plans resolved from the entitlement, a trial and a default plan, with counters per limited resource.
- **OAuth2 with PKCE and integrations.** Open registries of providers and purposes, encrypted tokens, automatic refresh.
- **Encryption.** AES-256-GCM with a key derived per value, the context as authenticated data, key ids for rotation and a job to re-encrypt.
- **Activities.** An audit trail fed by the events of the other modules, which never breaks the caller.
- **Extensible.** Every entity has an extension registry and a `properties` bag, and every integration point is a port or a registry: no provider code inside the modules.
- **Multi tenant runtimes.** Run each isolated tenant with its own database and secrets in the same process.
- **HTTP layer.** A small controller and a handler for API Gateway v2 (Lambda), with permission checks per route.

## Install

```bash
yarn add nanosaas
```

Needs Node 24 or later and a MongoDB database. The package ships ESM and CJS and its own types.

## Quick start

```ts
import { configure } from 'nanosaas/common'
import { register, login } from 'nanosaas/authentication'
import { createOrganization } from 'nanosaas/organizations'

configure({
    appName: 'myapp',
    dbUri: process.env.MYAPP_DB_URI,
    apiBaseUrl: 'https://api.myapp.com',
})

const session = await register({
    payload: { email: 'ana@myapp.com', password: 'a-long-password' },
    ipAddress,
    rateLimit: true,
})
```

`register` creates the user and their personal organization and answers the tokens. Set `JWT_SECRET` and a `<PREFIX>_ENCRYPTION_KEY_V1` in the environment first: [getting started](docs/getting-started.md) lists every setting.

## One package, many entry points

Import only what you use.

| Import | What it gives you |
|---|---|
| `nanosaas/common` | `configure`, errors, `Scope`, actors, request context, encryption, tenants |
| `nanosaas/users` | users, preferences, extensions |
| `nanosaas/authentication` | register, login, refresh, logout, password reset |
| `nanosaas/organizations` | organizations, members, invitations, roles |
| `nanosaas/groups` | groups of the members of an organization |
| `nanosaas/billing` | accounts, subscriptions, checkout, webhooks |
| `nanosaas/plans` | plans and limits |
| `nanosaas/oauth` | OAuth2 PKCE flow, providers and purposes |
| `nanosaas/integrations` | connected services and their credentials |
| `nanosaas/activities` | activity tracking |
| `nanosaas/verifications` | one time codes and magic links that confirm an action |
| `nanosaas/api-keys` | long lived keys with the brand of your app |
| `nanosaas/notifications` | inbox, preferences and delivery to email, SMS, WhatsApp, push or any channel you register |
| `nanosaas/db` | `MongoRepository`, `ensureIndexes` |
| `nanosaas/http` | `BaseController`, routes, the Lambda handler |
| `nanosaas/events` | the in process event bus |
| `nanosaas/rate-limit` | rate limiting with a pluggable store |
| `nanosaas/crypto` | encryption helpers and `reencrypt` |

## Design principles

- **Organization first.** Tenant documents always carry `organizationId`; `ownerId` is only the creator. A single user app is just an organization of one.
- **Nothing implicit.** Every repository method takes a `Scope`, and control fields come from it, never from the payload.
- **Ports, not providers.** Email, billing, rate limit storage, OAuth state and roles are interfaces you can replace.
- **Your brand, not ours.** `appName` decides the environment variables, the database name, the token issuer and the error source. Collections keep standard names, with an optional prefix.
- **Safe by default.** Access tokens carry no personal data, secrets never travel in plain text, and the library never loads `.env` or creates databases, collections or indexes on its own: you apply the exported index specs in a deploy step.

## Documentation

- [Getting started](docs/getting-started.md)
- [Conventions](docs/conventions.md)
- [Users and authentication](docs/users-and-authentication.md)
- [Organizations](docs/organizations.md)
- [Roles and permissions](docs/permissions.md)
- [Actor and request context](docs/actor-and-context.md)
- [Tenants](docs/tenants.md)
- [Billing and plans](docs/billing-and-plans.md)
- [OAuth and integrations](docs/oauth-and-integrations.md)
- [Encryption](docs/encryption.md)
- [Extensions](docs/extensions.md)
- [Activities](docs/activities.md)
- [Verifications](docs/verifications.md)
- [API keys](docs/api-keys.md)
- [Notifications](docs/notifications.md)
- [HTTP](docs/http.md)

## Contributing

Issues and pull requests are welcome. Before opening one:

```bash
yarn install
yarn typecheck
yarn test
yarn build
```

Tests run against an in memory fake of the Mongo client, so they need no database. Keep the code style of the repository (no semicolons, single quotes, four spaces, trailing commas, enums for fixed sets of values) and add a line to the [changelog](CHANGELOG.md) for every change a user of the package can notice.

## License

[Apache-2.0](LICENSE)
