# Organizations

`nanosaas/organizations`: `createOrganization`, `listOrganizations`, `getOrganization`, `updateOrganization`, `deleteOrganization`, `ensurePersonalOrganization`, `resolveOrganization`, members (`listOrganizationMembers`, `addOrganizationMember`, `changeMemberRole`, `removeMember`), invitations (`createInvitation`, `listInvitations`, `revokeInvitation`, `lookupInvitation`, `acceptInvitation`), `removeUserMemberships` and the avatar (`setOrganizationAvatar`, `removeOrganizationAvatar`).

`listOrganizationMembers` answers each member with the `email`, `firstName`, `lastName` and `avatarUrl` of the user.

The organization has an `avatarUrl` (an https URL of up to 2048 characters) that comes back in `OrganizationView` from `createOrganization`, `listOrganizations`, `getOrganization` and `updateOrganization`. `setOrganizationAvatar({ organizationId, payload: { avatarUrl }, actor })` and `removeOrganizationAvatar({ organizationId, actor })` need `organization.update`, and `updateOrganization` ignores `avatarUrl`. An address that is not https answers 400 `INVALID_AVATAR_URL`.

An organization can carry where it comes from: `source` (a text that your app defines), `externalId` (the id of the customer in the system that created it, unique among organizations) and `domains` (email domains, lowercase, each one in a single organization). `OrganizationView` returns them, a membership has its own `source` (how the person joined), and nobody can write them through `createOrganization` or `updateOrganization`.

Organizations without an owner: `createManagedOrganization({ scope, payload: { name, source, externalId, domains }, createdBy })`, `getManagedOrganization`, `listManagedOrganizations`, `updateManagedOrganization` and `deleteManagedOrganization` run only from a trusted `scope` and need no user. They are for an app whose users are not the ones who set up the organizations (the people of each customer sign in and are added with `addOrganizationMember`). The organization starts with no members, and its `source` blocks the rename and the deletion by its own people (409). `deleteManagedOrganization` publishes `OrganizationEventType.DELETED` and removes members and invitations; groups go with `registerGroupSubscribers`.

A trusted `scope` also works in `setOrganizationAvatar` and `removeOrganizationAvatar`, which answer the `OrganizationRecord` instead of the view with the role of a person, so the owner of an app can give a logo to an organization that has no members. A trusted `scope` also works in `removeMember`, `changeMemberRole`, `assignMemberRoles`, the invitations and `listOrganizationMembers`, with no person involved. `addOrganizationMember` from a trusted flow keeps `payload.source` in the membership (for example `domain`), and an invitation that a person accepts leaves `MembershipSource.INVITATION`. For an app that joins people by the domain of their email or by a list of invited emails: `findOrganizationByDomain({ scope, domain })` answers the organization of a domain, and `acceptPendingInvitations({ scope, userId, email })` joins the person to every organization that invited that email. Both are only safe when the email is verified, as it is in a social login of a provider that verifies it, never in a password form.

Base roles: `OrgRole.OWNER`, `ADMIN`, `MEMBER`, plus the roles of the product that a member can carry (`assignMemberRoles`). See [roles and permissions](permissions.md).

| Action | Permission |
|---|---|
| view the organization, list members | `organization.read`, `members.read` (every member) |
| rename, set or remove the avatar | `organization.update` |
| invite, list and revoke invitations, assign roles of the product | `members.manage` |
| invite an admin, change base roles | `ownership.manage` (owner) |
| remove a member | `members.manage` (an admin cannot remove another admin) or the member themself |
| delete the organization | `organization.delete` (owner), only when alone and not personal |

The personal organization cannot be deleted and cannot have invitations. The owner cannot leave.

`addOrganizationMember({ organizationId, userId, payload: { role, roles }, actor })` adds a person who already has an account, with no invitation: for an app that decides by itself who belongs to an organization (for example everybody who signs in to it). It answers `{ added }`, does nothing when the person is already a member and publishes `OrganizationEventType.MEMBER_ADDED` only when it added them. The role is `MEMBER` unless `ADMIN` is asked; an owner cannot be added, and a personal organization has no members (409). A person needs `members.manage` (and `ownership.manage` for an admin, and every permission of the roles they hand out); a flow that runs on its own passes a trusted `scope` instead of an actor.

Invitations: `createInvitation` returns the token once (only its hash is stored); pass `acceptUrl` and `sendEmail: true` to send it through the `EmailProvider`. Accepting requires the invited email. Expired invitations are removed by a TTL index.

`deleteOrganization` publishes `OrganizationEventType.DELETED` first; a required subscriber that fails (an app that still has resources in it) cancels the deletion with a 409.
