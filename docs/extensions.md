# Extensions

Add fields of your product to the entities of the core without forking them.

| Entity | Register with | Registry |
|---|---|---|
| User (root or `preferences`) | `registerUserExtension` | `userExtensions` |
| Organization | `registerOrganizationExtension` | `organizationExtensions` |
| Membership | `registerMembershipExtension` | `membershipExtensions` |
| Integration | `registerIntegrationExtension` | `integrationExtensions` |
| Billing account | `registerBillingAccountExtension` | `billingAccountExtensions` |
| Subscription | `registerSubscriptionExtension` | `subscriptionExtensions` |
| Activity | `registerActivityExtension` | `activityExtensions` |

```ts
import { registerUserExtension } from 'nanosaas/users'

registerUserExtension({
    key: 'marketing',
    clientWritable: false,
    fromJSON: props => new Marketing(props),
    toJSON: value => ({ drawNumber: value.drawNumber }),
})
```

- `key`: where it lives in the document (`marketing`, or `preferences.<key>` with `location: UserExtensionLocation.PREFERENCES`).
- `clientWritable: false` (default): the whole path is protected, a client payload cannot write it. With `true`, list the sub paths that stay protected in `protectedPaths` (`acquisition.referrerCode`).
- Register before the first use case runs: repositories read the protected paths when they are created.
- Typing: augment the interfaces of the entity, `UserExtensionValues` (instance) and `UserExtensionProps` (raw props); the same pair exists per entity (`OrganizationExtensionValues`, `IntegrationExtensionValues`...).

```ts
declare module 'nanosaas/users' {
    interface UserExtensionValues { marketing?: Marketing }
    interface UserExtensionProps { marketing?: { drawNumber?: string } }
}
```

Every entity also has a `properties` bag for what you do not want to model. It is never client writable (only trusted scopes write it). Unknown keys inside a user's `preferences` are kept as properties of the `UserPreferences` instance.
