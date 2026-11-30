# Roles and permissions

## The model

- A **permission** is an action on a resource (`billing.manage`, `agents.observe`). Code checks permissions, never roles.
- A **role** is a named set of permissions. The membership of a user in an organization has a **base role** (`OrgRole.OWNER`, `ADMIN`, `MEMBER`) and a list of **roles of the product** (`roles`). The effective permissions are the union.
- The role lives in the `memberships` collection, one document per user and organization. It is never in the user document, so a user can be admin in organization A and a plain member in B. `UserRole` (`user`, `admin`) is only the role of a platform operator, for `Scope.asAdmin`.

## A role belongs to one organization

The role is the membership of a user in an organization, one document per user and organization (unique), so the same person can be an admin in A, a plain member in B and have an accountant role in C. Nothing about the role travels with the user or with the token: the routes resolve the membership of the organization of the request, the permissions are those of that organization, and the repositories only return the documents of it. An admin of A who names B in a request is refused (403) because the checks look for the membership in the organization that is named, not in the active one.

`UserRole.ADMIN` in the user document is a different thing: an operator of the platform, who can use `Scope.asAdmin` across every organization. When an operator must act on one organization only, `Scope.asAdmin(user, { organizationId })` limits what it reads, counts, changes, deletes and creates to that organization (in the repositories that have organizations).

## Base roles

| Role | Permissions |
|---|---|
| `owner` | all of them, including the ones the product registers later |
| `admin` | all of them except `organization.delete` and `ownership.manage` |
| `member` | `organization.read`, `members.read` |

The permissions of the core are in `Permission`: `organization.read|update|delete`, `ownership.manage`, `members.read|manage`, `groups.read|manage`, `billing.read|manage`, `integrations.read|manage`, `activities.read`. A plain member sees the organization and who is in it, nothing else: billing, integrations, groups and the activity need a role.

## Define the roles of your product

```ts
import { defineRole, permissions, Permission } from 'nanosaas/common'

permissions.register('agents.read', 'agents.observe', 'agents.traces')

defineRole({ key: 'accountant', permissions: [Permission.BILLING_READ, Permission.BILLING_MANAGE] })
defineRole({ key: 'developer', permissions: ['agents.read', 'agents.observe', 'agents.traces'] })
```

Define them once, at start, before serving requests. The roles are read through a `RoleSource` (`setRoleSource`), which by default is the code catalog (`CodeRoleSource`). It is asynchronous and receives the organization, so a product can later answer with roles that each organization defines in the database without changing the callers of the core. A role can only list permissions that were registered, cannot redefine a base role and cannot have all the permissions.

## Assigning

| Who | Can |
|---|---|
| owner | change base roles (`changeMemberRole`), assign any role of the product to anyone |
| admin | assign roles of the product to members, invite members with roles; cannot make anyone admin, touch another admin or the owner |
| a role with `members.manage` | invite and remove members and assign roles, **only roles whose permissions it already has** |

Nobody can hand out a permission they do not have. `assignMemberRoles({ organizationId, userId, payload: { roles } })` replaces the roles of the product of the member (an empty list removes them); invitations carry `roles` too and they are applied when the invitation is accepted.

## Checking

- Data access: `Scope.allow(actor, Permission.BILLING_READ)` gives the scope of the active organization when the user has every permission, 403 when not, 400 when there is no active organization. The use cases of the core already do it (billing, integrations, activities).
- Your own code: `actor.can('agents.observe')`.
- HTTP: `can: ['agents.observe']` in the route (see [HTTP](http.md)). `listOrganizations` and `getOrganization` answer the `roles` and the effective `permissions` of the user, so a UI can hide what the user cannot use.
- Operating on yourself (your account, your password) uses `Scope.self`, which does not depend on any organization or role.

## Delegated tokens (control plane and tenants)

When a product has a control plane that manages isolated tenants (each with its own database and secrets, like an AI agent of a platform), the people of the control plane have no account in the tenant. They enter with a short lived token that says what they can do there:

```ts
// control plane, inside the configuration of the tenant (runWithConfigs)
const rules = [
    { permission: 'agents.observe', scope: 'observe' },
    { permission: 'agents.traces', scope: 'traces' },
    { permission: 'agents.data.read', scope: 'data.read' },
]
const { token, scopes } = issueDelegatedToken({ actor, audience: 'tenant-admin', rules })   // 403 if no rule applies

// tenant, in its admin routes
const actor = verifyDelegatedToken(token, 'tenant-admin')
actor.require('traces')                                   // 403 when the token lacks that scope
const scope = Scope.asAdmin({ userId: actor.userId, isAdmin: () => actor.isAdmin() })
```

The scopes of the token are only the ones whose permission the user has, so a developer never receives `data.read`. The token lasts 10 minutes (`expiresIn` to change it), carries the user of the control plane (for the audit trail), the organization and the roles, and is signed with the secret of the tenant, so it is worthless in another one.
