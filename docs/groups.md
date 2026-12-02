# Groups

`nanosaas/groups`: named sets of the members of an organization, such as marketing, finance or sales. A group belongs to one organization and a member can be in as many groups of it as needed. A group says who someone is inside the organization; what a group can see or do is up to the product (for example, showing a tool only to the groups that were given it).

`createGroup`, `listGroups`, `getGroup`, `updateGroup`, `deleteGroup`, `listGroupMembers`, `addGroupMember`, `removeGroupMember`, `listGroupsOfUser` and `removeUserGroups`.

```ts
import { createGroup, addGroupMember, listGroupsOfUser } from 'nanosaas/groups'

const group = await createGroup({ actor, organizationId, payload: { name: 'Finance', description: 'Accounting and payments' } })
await addGroupMember({ actor, organizationId, groupId: String(group._id), userId })

const groups = await listGroupsOfUser({ actor, organizationId })
```

`listGroupMembers` answers each member with the `email`, `firstName`, `lastName` and `avatarUrl` of the user.

The organization comes from `organizationId` or, when it is missing, from the active organization of the `actor`.

| Action | Permission |
|---|---|
| create, rename, delete, add and remove members | `groups.manage` |
| list groups, read one, list its members | `groups.read` |
| read the groups of yourself (`listGroupsOfUser`) | none, you only need to belong to the organization |
| read the groups of another person | `groups.read` |

Owners and admins have both permissions. A plain member has neither, so they cannot browse the groups of the organization, only read their own. Product roles can carry `groups.read` or `groups.manage` like any other permission.

Rules:

- The name is required, up to 80 characters, and unique in the organization without regard to case (409 `GROUP_NAME_TAKEN`). The description is optional, up to 500; an empty one removes it.
- Only a member of the organization can join a group (404 otherwise). Adding someone twice does nothing.
- A group of another organization answers 404, the same as one that does not exist.
- `listGroupsOfUser` answers an empty list when the person is not a member of the organization.
- A flow that runs without a person (a job, a service) passes a trusted `scope` and names the `organizationId`; the permission check is skipped.

Cleanup:

- `registerGroupSubscribers()` listens to `OrganizationEventType.MEMBER_REMOVED` and `DELETED` to drop the groups of a member that leaves and the groups of a deleted organization. Call it once when the app starts, after any `eventBus.clear()`.
- When an account is deleted, call `removeUserGroups({ userId })` next to `removeUserMemberships`.

Events: `GroupEventType.CREATED`, `UPDATED`, `DELETED`, `MEMBER_ADDED` and `MEMBER_REMOVED`, with `organizationId`, `groupId` and, for members, `userId`.

Indexes: `GROUP_INDEXES` (collections `groups` and `group_memberships`) go to `ensureIndexes` like the rest.
