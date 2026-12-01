# Sharing

`nanosaas/sharing`: a record belongs to a person and the owner can share it, the way a document is shared in Google Docs or Notion. The owner is always a person; an organization never owns a record, it is something to share with.

## Who it can be shared with

`sharedWith` is a list of `{ type, id, permission }`:

| `type` | `id` | Reaches |
|---|---|---|
| `user` | a user | that person |
| `group` | a group | the people who are in it now |
| `organization` | an organization | the people who are members of it now |

A group or an organization is resolved when the record is read, so who is in it today decides, and a person who leaves it loses the access with nothing to clean up. Sharing with a group or an organization is only allowed to who is in it.

## Permissions

`read` sees and uses the record, `write` also changes it, `manage` also decides who else has access and can delete it. The owner always has `manage`. When several shares reach the same person the highest one counts.

## Turning it on

A repository shares when it is created with `sharing: true` (not together with `tenant`). A scope that carries who is asking, which `withViewer` builds, reads and writes the records of the person plus the ones shared with them; the kind of the scope (`canView`, `canEdit`, `canManage`) says which permission is needed. A scope without a viewer sees only what the person owns, as always.

```ts
import { MongoRepository, Scope } from 'nanosaas/db'
import { shareRecord, unshareRecord, listShares, withViewer, sharingIndexes } from 'nanosaas/sharing'

const documents = new MongoRepository<DocumentProps>({ collection: 'documents', scoped: true, sharing: true })

const scope = await withViewer(Scope.canView(actor), actor)
const mine = await documents.findAll({ where: {}, scope })

await shareRecord({ actor, repository: documents, recordId, type: ShareType.GROUP, id: groupId, permission: SharePermission.READ })
await unshareRecord({ actor, repository: documents, recordId, type: ShareType.GROUP, id: groupId })
const shares = await listShares({ actor, repository: documents, recordId })
```

- `sharedWith` is protected: nobody writes it in a payload, only `shareRecord` and `unshareRecord` do, and only for who manages the record.
- A record that the person cannot see answers 404; one they can see but not manage answers 403 on `shareRecord`. A person can always take themselves out of a record with `unshareRecord`.
- `sharingIndexes(collection)` is the index that the lookup uses; add it to the indexes of your app.
- If your records have the old shape `{ userId, permission }`, run `migrateLegacyShares(db, ['documents'])` once. It rewrites them as `{ type: 'user', id, permission }` and can be repeated.
- Not included yet: sharing with everybody who is signed in, or with anybody who has a link.
