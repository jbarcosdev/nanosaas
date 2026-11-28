# HTTP

`BaseController` (framework agnostic) with a `routes` table keyed by `'METHOD /path'`:

```ts
class OrganizationsController extends BaseController {
    protected routes: Record<string, Route> = {
        'GET /organizations': { loadUser: true, handler: async ({ actor }) => json(HttpStatus.OK, await listOrganizations({ actor })) },
        'POST /organizations/{orgId}/invitations': { org: MANAGER_ROLES, handler: async ctx => json(HttpStatus.CREATED, await createInvitation({ actor: ctx.actor, organizationId: ctx.params.orgId, payload: ctx.body })) },
        'POST /auth/login': { public: true, handler: async ctx => json(HttpStatus.OK, await login({ payload: ctx.body, ipAddress: ctx.ip, rateLimit: true })) },
    }
}
```

- `public: true` skips authentication. Otherwise the access token is verified.
- `loadUser: true` also puts the profile of the user (email, name, preferences) in `ctx.actor`. Without it the actor is built from the token and nothing is read.
- `org: [roles]` also resolves the active organization from `{orgId}` or the `x-organization-id` header (the first one of the user otherwise), checks the base role and sets it on `ctx.actor`, ready for `Scope`.
- `can: [permissions]` does the same and then requires every permission (403 with the missing ones in `details.required`). `ctx.organization` has the id, the role, the roles of the product and the effective permissions. Prefer `can` to `org`.
- Errors become `{ message, details? }` with the status of the `HttpError`; a 429 gets `Retry-After`; anything else is reported and answers 500.

`createApiHandler(modules)` is the API Gateway v2 (Lambda) adapter: each module lists its route keys and loads its controller lazily.

## Client context

A webhook that verifies a signature reads the exact bytes of the body from `ctx.request.rawBody` (decoded from base 64 when needed); `ctx.body` is the parsed one.

The client sends its context as JSON (`{ client: { app, device }, situation: { timezone, locale, theme } }`) in `x-client-context`. The result is `ctx.requestContext`, with the request id, path, ip and user agent filled in. `trustedIpHeader` in `createApiHandler` makes the handler read the client ip from a header; use it only behind a proxy that sets it.
