# Tenants

Two words that are easy to mix up:

- An **organization** is a group of people that share data inside one database. Every document of a repository created with `tenant: true` carries its `organizationId`, and `Scope` decides what a person can do there. This is the default and what most products need. See [organizations](organizations.md).
- A **tenant** is an isolated unit of a platform: its own database, its own secrets and its own configuration. A platform that creates one per customer resource (an agent, a project, a site) serves all of them from the same code and the same process.

A product can have only organizations, or organizations that own tenants. A tenant never replaces the organization: the people that belong to an organization are the owners and administrators of the tenants it owns, and they reach them from the control plane.

## Running as one tenant

`runWithTenant(tenantId, configs, fn)` runs `fn` (and everything it awaits) with the settings and the identity of one tenant:

```ts
import { runWithTenant } from 'nanosaas/common'

await runWithTenant(String(agent._id), agent.configs, () => handleRequest(event))
```

Inside, every setting resolves in this order: the configs of the tenant, then `configure`, then the environment. That includes the database (`<PREFIX>_DB_URI`, `_DB_NAME`), the signing keys, the issuer and `collectionPrefix`. Two tenants running at the same time in the same process never see each other's settings.

The id of the tenant is part of the context of the encrypted values: a secret written with `encryptConfigValue(name, value, { tenantId })` only opens inside the same tenant, so a value copied from one tenant to another does not work. See [encryption](encryption.md).

`runWithConfigs(configs, fn, { tenantId })` is the same function with the options as an object.

## People of the control plane

The people who manage a tenant have no account inside it. They enter with a short lived delegated token that says what they can do there, issued after the control plane checked their permissions in the organization. See [roles and permissions](permissions.md).

The people that use the tenant (the end users of an agent, for example) register inside it, with the database and the permissions of that tenant. They have nothing to do with the roles of the organization that owns it.

## What to keep in mind

- Run one tenant per request. Do not call `runWithTenant` inside another one for a different tenant.
- Connections are kept per database URI: tenants with the same URI share one, a different URI opens its own. Anything you cache at module level is shared by every tenant, so key it by tenant id.
- Applying indexes in a tenant database is a deployment step of that tenant, like in any other database.
