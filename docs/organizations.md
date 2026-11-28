# Organizations

`nanosaas/organizations`: `createOrganization`, `listOrganizations`, `getOrganization`, `updateOrganization`, `deleteOrganization`, `ensurePersonalOrganization`, `resolveOrganization`, members (`listOrganizationMembers`, `changeMemberRole`, `removeMember`), invitations (`createInvitation`, `listInvitations`, `revokeInvitation`, `lookupInvitation`, `acceptInvitation`) and `removeUserMemberships`.

Base roles: `OrgRole.OWNER`, `ADMIN`, `MEMBER`, plus the roles of the product that a member can carry (`assignMemberRoles`). See [roles and permissions](permissions.md).

| Action | Permission |
|---|---|
| view the organization, list members | `organization.read`, `members.read` (every member) |
| rename | `organization.update` |
| invite, list and revoke invitations, assign roles of the product | `members.manage` |
| invite an admin, change base roles | `ownership.manage` (owner) |
| remove a member | `members.manage` (an admin cannot remove another admin) or the member themself |
| delete the organization | `organization.delete` (owner), only when alone and not personal |

The personal organization cannot be deleted and cannot have invitations. The owner cannot leave.

Invitations: `createInvitation` returns the token once (only its hash is stored); pass `acceptUrl` and `sendEmail: true` to send it through the `EmailProvider`. Accepting requires the invited email. Expired invitations are removed by a TTL index.

`deleteOrganization` publishes `OrganizationEventType.DELETED` first; a required subscriber that fails (an app that still has resources in it) cancels the deletion with a 409.
