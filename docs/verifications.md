# Verifications

A verification proves that a person controls something (an email, a phone, an account) before an action: changing a password, deleting an account, verifying a phone number, resetting a password from a mobile app. It is a code that the person types (one time codes, or OTP) or a link that the person opens (magic links).

nanosaas only creates and checks verifications. It never sends them: your app receives the secret when it issues the verification and delivers it by email, SMS, WhatsApp, a call or whatever channel fits.

## Issuing

```ts
import { issueVerification, VerificationPurpose } from 'nanosaas/verifications'

const { secret, expiresAt } = await issueVerification({ purpose: VerificationPurpose.PASSWORD_CHANGE, subject: 'ana@mail.com' })
```

- `purpose` says what the verification is for. A code issued for one purpose never works for another.
- `subject` is what is being verified (an email, a phone number, a user id). It is trimmed and lowercased, and a code only works for the subject it was issued to.
- `format` is `VerificationFormat.CODE` (digits, the default) or `VerificationFormat.LINK` (a long random token). `ttlSeconds`, `codeLength`, `maxAttempts` and `issueLimit` override the defaults of the purpose for one call.
- `metadata` is saved with the verification and comes back when it is confirmed, for example the phone number that will be marked as verified.
- The secret is answered once and only its hash is stored.
- Issuing a new verification for the same purpose and subject invalidates the previous one that is still pending.
- The number of verifications issued for the same purpose and subject in a window is limited (5 an hour by default, `issueLimit`). Over the limit it answers 429 `TOO_MANY_ATTEMPTS` with `details.retryAfterSeconds`. Limit by IP in your app, which knows it.

## Confirming

```ts
import { confirmVerification } from 'nanosaas/verifications'

const { subject, metadata } = await confirmVerification({ purpose: VerificationPurpose.PASSWORD_CHANGE, subject: 'ana@mail.com', secret: '482913' })
```

- A code is confirmed with its `subject`. A link is confirmed with the token alone, and the answer carries the subject it was issued to.
- It answers the subject and the metadata and consumes the verification: it works once. Do the action in the same use case that confirms it, so no proof is left around.
- A wrong code counts as an attempt and answers 400 `INVALID_TOKEN` with `details.attemptsLeft`. At the maximum the verification is invalidated even if the right code comes later, and the next try answers 429 `TOO_MANY_ATTEMPTS`.
- A verification that expired answers 400 `VERIFICATION_EXPIRED`. Anything else that does not match answers 400 `INVALID_TOKEN`.

## Purposes

`VerificationPurpose` has `PASSWORD_CHANGE`, `PASSWORD_RESET`, `ACCOUNT_DELETE` and `EMAIL_VERIFY`. The set is open: register your own with its own defaults before using it.

```ts
import { verificationPurposes } from 'nanosaas/verifications'

verificationPurposes.register({ purpose: 'phone_verify', ttlSeconds: 300, codeLength: 4, maxAttempts: 3, issueLimit: { max: 3, windowSeconds: 3600 } })
```

The defaults are a 6 digit code that lasts 15 minutes, 5 attempts and 5 verifications an hour. An unknown purpose answers 400 `INVALID_VERIFICATION_PURPOSE`.

## What is kept

A verification is never deleted when it expires or is used. The record stays with the purpose, the subject, when it was issued, its attempts and when it was used or invalidated, so you can tell what was asked and what happened. `purgeVerifications({ olderThan })` deletes the ones issued before that date and answers how many; schedule it in your app (a monthly job, for example) with the retention you want.

`VERIFICATION_INDEXES` has the indexes, to add to `ensureIndexes`. There is no TTL index because nothing expires by itself.
