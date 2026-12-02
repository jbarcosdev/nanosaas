import { VerificationFormat } from '../entities'

export enum VerificationPurpose {
    ACCOUNT_DELETE = 'account_delete',
    EMAIL_VERIFY = 'email_verify',
    PASSWORD_CHANGE = 'password_change',
    PASSWORD_RESET = 'password_reset',
}

export interface VerificationIssueLimit {
    max: number
    windowSeconds: number
}

export interface VerificationPurposeDefinition {
    purpose: string
    format?: VerificationFormat
    ttlSeconds?: number
    codeLength?: number
    maxAttempts?: number
    issueLimit?: VerificationIssueLimit
}

export type ResolvedVerificationPurpose = Required<VerificationPurposeDefinition>

const DEFAULTS: Omit<ResolvedVerificationPurpose, 'purpose'> = {
    format: VerificationFormat.CODE,
    ttlSeconds: 15 * 60,
    codeLength: 6,
    maxAttempts: 5,
    issueLimit: { max: 5, windowSeconds: 60 * 60 },
}

export class VerificationPurposeRegistry {
    private readonly definitions = new Map<string, VerificationPurposeDefinition>()

    constructor () {
        for (const purpose of Object.values(VerificationPurpose)) this.register({ purpose })
    }

    register (...definitions: VerificationPurposeDefinition[]): void {
        for (const definition of definitions) this.definitions.set(definition.purpose, definition)
    }

    has (purpose: string): boolean {
        return this.definitions.has(purpose)
    }

    resolve (purpose: string): ResolvedVerificationPurpose | undefined {
        const definition = this.definitions.get(purpose)
        if (!definition) return undefined

        return {
            purpose,
            format: definition.format ?? DEFAULTS.format,
            ttlSeconds: definition.ttlSeconds ?? DEFAULTS.ttlSeconds,
            codeLength: definition.codeLength ?? DEFAULTS.codeLength,
            maxAttempts: definition.maxAttempts ?? DEFAULTS.maxAttempts,
            issueLimit: definition.issueLimit ?? DEFAULTS.issueLimit,
        }
    }

    list (): string[] {
        return [...this.definitions.keys()]
    }
}

export const verificationPurposes = new VerificationPurposeRegistry()
