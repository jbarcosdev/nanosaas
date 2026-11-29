import { AuthorizationRequest, CompletedAuthorization, FailedAuthorization, PreparedAuthorization } from '../entities'

export interface OAuthPurposeHandler {
    readonly purpose: string
    readonly requiresUser: boolean
    readonly requiresRefreshToken?: boolean
    prepare (request: AuthorizationRequest): Promise<PreparedAuthorization>
    complete (input: CompletedAuthorization): Promise<string>
    failure (input: FailedAuthorization): string
}

export class OAuthPurposeRegistry {
    private readonly handlers = new Map<string, OAuthPurposeHandler>()

    register (handler: OAuthPurposeHandler): void {
        this.handlers.set(handler.purpose, handler)
    }

    resolve (purpose: string): OAuthPurposeHandler | undefined {
        return this.handlers.get(purpose)
    }

    clear (): void {
        this.handlers.clear()
    }
}

export const oauthPurposes = new OAuthPurposeRegistry()
