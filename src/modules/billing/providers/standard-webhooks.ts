import { createHmac, timingSafeEqual } from 'node:crypto'

export enum WebhookHeader {
    ID = 'webhook-id',
    TIMESTAMP = 'webhook-timestamp',
    SIGNATURE = 'webhook-signature',
}

const SECRET_PREFIX = 'whsec_'
const SIGNATURE_VERSION = 'v1'
const MILLISECONDS_IN_SECOND = 1000

const keysOf = (secret: string): Buffer[] => {
    const keys = [Buffer.from(secret, 'utf8')]

    if (secret.startsWith(SECRET_PREFIX)) keys.unshift(Buffer.from(secret.slice(SECRET_PREFIX.length), 'base64'))

    return keys
}

export const verifyStandardWebhook = (rawBody: string, headers: Record<string, string | undefined>, secret: string, toleranceSeconds: number, now = Date.now()): boolean => {
    const id = headers[WebhookHeader.ID]
    const timestamp = headers[WebhookHeader.TIMESTAMP]
    const signatures = headers[WebhookHeader.SIGNATURE]
    if (!id || !timestamp || !signatures) return false

    const seconds = Number(timestamp)
    if (!Number.isFinite(seconds) || Math.abs(now / MILLISECONDS_IN_SECOND - seconds) > toleranceSeconds) return false

    const content = `${id}.${timestamp}.${rawBody}`
    const received = signatures.split(' ').map(item => item.split(',')).filter(([version]) => version === SIGNATURE_VERSION).map(([, value]) => Buffer.from(value ?? '', 'base64'))

    return keysOf(secret).some(key => {
        const expected = createHmac('sha256', key).update(content).digest()

        return received.some(candidate => candidate.length === expected.length && timingSafeEqual(candidate, expected))
    })
}
