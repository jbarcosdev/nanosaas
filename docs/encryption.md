# Encryption

One scheme for everything that must not be stored or deployed in clear: the secrets of the environment, the secrets of each tenant and the secrets stored in the database (the refresh token of an integration). There is no other cipher in the package.

## Format

`ENC:v2:<key id>:<data>`

- `v2` is the version of the format. `<key id>` says which master key made it (`1`, `2`...). `<data>` is base64url of the salt, the nonce, the encrypted text and the authentication tag.
- AES-256-GCM. The key of each value is derived with HKDF-SHA256 from the master key, a random salt of that value and the purpose (`config` or `data`), so two values never share a key and the same text never gives the same result.
- The **context** (what the value is and whom it belongs to) goes in as authenticated data. A value only opens in the context where it was made: copied to another document, another field, another tenant or another setting, it fails.
- A value that is not in this format is never returned as if it were valid: plain text, an older format and a damaged value are refused with a `DecryptionError` whose `reason` says which (`not_encrypted`, `legacy_format`, `invalid_format`, `unknown_key`, `authentication_failed`). The errors never carry the value, the context or the key.

## Keys

The master keys are in the environment of the process (never in the database, never in the configuration of a tenant):

| Variable | Meaning |
|---|---|
| `<PREFIX>_ENCRYPTION_KEY_V1`, `_V2`... | the master keys, each one with its number as id |
| `<PREFIX>_ENCRYPTION_KEY_CURRENT` | which one writes (by default the highest number) |
| `<PREFIX>_ENCRYPTION_KEY_V<N>_ITERATIONS` | only for a key that is a passphrase, see below |

`<PREFIX>` is the one of the solution (`appName`). They can also be given with `configure({ encryptionKeys, currentEncryptionKey })`, or the whole provider replaced with `setKeyProvider` (a key service, for example).

A key is a random text of at least 32 characters: `generateEncryptionKey()` gives one (256 random bits). That is what makes the scheme safe without a slow derivation: an attacker with a copy of the database or of the lambdas has to guess a random key, and the cost of one guess does not change that. A key shorter than 32 characters is refused.

**Iterations.** A random master key needs no stretching, so a value costs about 10 microseconds, in the environment and in the database alike. If a key must be a passphrase that a person types, give it `iterations` (at least 100,000, and a passphrase of at least 16 characters): it is stretched **once per process**, on first use, and not per value, so it never slows a request. Prefer a random key.

## The environment and the tenants

`secretManager.get(name)` reads the settings of the process, or of the tenant when it runs inside `runWithConfigs(configs, fn, { tenantId })`, and decrypts the ones that start with `ENC:`. A setting that is not encrypted is returned as it is (a name of a database is not a secret). The context of a setting is its name and the tenant: `config:<tenant>:<NAME>`.

To encrypt a setting, at deploy time or when a tenant is created:

```ts
import { encryptConfigValue } from 'nanosaas/crypto'

const secret = encryptConfigValue('JWT_SECRET', value, { tenantId: String(agent._id) })
```

The name has to be the one that the code reads, and the tenant the one that it runs with. A secret moved to another tenant, or renamed, stops opening.

## The database

A repository declares its encrypted fields and the rest is automatic:

```ts
new MongoRepository<IntegrationProps>({ collection: Collection.INTEGRATIONS, encrypted: ['credentials.refreshToken', 'credentials.apiKey'] })
```

It encrypts when it writes and decrypts when it reads, with the context `<collection>:<id of the document>:<path>` (the standard name of the collection, so a prefix does not matter). Integrations encrypt their `refreshToken` and `apiKey` this way. What to keep in mind:

- The values are plain in the code that reads them and encrypted in the database. Do not return a whole document to a client: the views of the package leave the credentials out.
- A document gets its id before it is inserted, because the id is part of the context.
- A patch or an update that is not by id looks up the document first, and then writes by its id. If nothing matches, nothing is written.
- Setting a whole object that contains an encrypted field is fine; setting a field **inside** an encrypted one, a value that is empty, not a text or that already looks encrypted, is refused.
- An encrypted field cannot be changed in many documents at once (`updateMany`), because each value is tied to its own document.
- An encrypted field cannot be used to search (`where`, `distinct`, `$or`...), because the stored text is never the same. A projection without `_id` is refused for the same reason that a document needs its id to be opened.
- `aggregate` returns the stored values, encrypted.
- A plain text in an encrypted field is an error when it is read (`not_encrypted`). `configure({ allowPlaintext: true })` accepts it, for the time of a migration only.
- A failure to decrypt one document fails the read that included it, and is reported. The error says the collection, the id and the path, never the value.

## Rotating a key

1. Add the new key (`..._ENCRYPTION_KEY_V2`) to every process, keeping the old one. New values use the highest number (or `_CURRENT`); old ones still open.
2. Re-encrypt what is stored, from a job:

```ts
import { reencrypt } from 'nanosaas/crypto'

await reencrypt({ db, collection: 'integrations', paths: ['credentials.refreshToken', 'credentials.apiKey'], dryRun: false })
```

It is a dry run unless `dryRun: false`. It skips what is already on the current key, writes only if the value did not change in the meantime (otherwise it counts a conflict and leaves it for the next run), reports what it could not open without stopping, and takes `filter` and `batchSize`. The settings of a tenant (`agents.configs` in a platform) are rewritten by the platform with `decryptConfigValue` and `encryptConfigValue`, and republished where they are copied.
3. When nothing is left on the old key, remove it.
