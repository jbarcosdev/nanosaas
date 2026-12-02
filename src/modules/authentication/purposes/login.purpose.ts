import { randomBytes } from 'node:crypto'
import { Scope } from '@common/db'
import { getPersonalOrganization } from '@common/config'
import { Actor } from '@common/base/actor'
import { eventBus } from '@common/events'
import { AuthorizationRequest, CompletedAuthorization, FailedAuthorization, OAuthFailure, OAuthPurpose, PreparedAuthorization } from '@modules/oauth/entities'
import { oauthPurposes, OAuthPurposeHandler } from '@modules/oauth/purposes'
import { EnsurePersonalOrganizationUseCase } from '@modules/organizations/use-cases/ensure-personal-organization.use-case'
import { UserProps } from '@modules/users/entities'
import { withDefaultPreferences } from '@modules/users/helpers/default-preferences'
import { UserRepository } from '@modules/users/repositories'
import { CreateUserUseCase } from '@modules/users/use-cases/create-user.use-case'
import { AuthEventPayload, AuthEventType } from '../helpers/auth-events'
import { SessionTokens } from '../helpers/session-tokens'
import { IssueSessionUseCase } from '../use-cases/issue-session.use-case'

enum ResultPage {
    SUCCESS = 'success',
    ERROR = 'error',
}

export interface LoginPurposeOptions {
    appUrl: string
    returnPath?: string
    localized?: boolean
    onPrepare?: (request: AuthorizationRequest) => Promise<void>
    allowLogin?: (input: CompletedAuthorization) => Promise<boolean>
    onRegistered?: (input: CompletedAuthorization, user: UserProps) => Promise<void>
    onLogin?: (input: CompletedAuthorization, user: UserProps, registered: boolean) => Promise<void>
    redirectUrl?: (session: SessionTokens, user: UserProps, input: CompletedAuthorization) => string
}

export class LoginPurposeHandler implements OAuthPurposeHandler {
    readonly purpose = OAuthPurpose.LOGIN
    readonly requiresUser = false
    readonly requiresRefreshToken = false

    constructor (
        private readonly options: LoginPurposeOptions,
        private readonly userRepository = new UserRepository(),
        private readonly createUser = new CreateUserUseCase(),
        private readonly ensurePersonalOrganization = new EnsurePersonalOrganizationUseCase(),
        private readonly issueSession = new IssueSessionUseCase(),
        private readonly events = eventBus,
    ) {}

    async prepare (request: AuthorizationRequest): Promise<PreparedAuthorization> {
        await this.options.onPrepare?.(request)

        return {}
    }

    async complete (input: CompletedAuthorization): Promise<string> {
        const { result, state, requestContext } = input
        const base = this.baseUrl(state.returnPath, requestContext?.situation?.locale)

        if (!result.email || !result.emailVerified) return this.errorUrl(base, OAuthFailure.EMAIL_NOT_VERIFIED)
        if (this.options.allowLogin && !await this.options.allowLogin(input)) return this.errorUrl(base, OAuthFailure.NOT_ALLOWED)

        const scope = Scope.system('social login: the user is not known before the provider answers')
        const found = await this.userRepository.findByEmailWithPassword(result.email, scope)
        if (found?.disabledAt) return this.errorUrl(base, OAuthFailure.ACCOUNT_DISABLED)

        const registered = !found
        const user = found ? found.toJSON() : await this.register(input)

        const session = await this.issueSession.execute({ user })

        if (registered) await this.options.onRegistered?.(input, user)

        await this.events.publish<AuthEventPayload>({ type: AuthEventType.LOGIN_SUCCEEDED, payload: { userId: String(user._id), provider: state.provider } })

        const { password: _password, ...userWithoutPassword } = user

        await this.options.onLogin?.(input, userWithoutPassword, registered)

        if (this.options.redirectUrl) return this.options.redirectUrl(session, userWithoutPassword, input)

        const language = user.preferences?.language?.isoCode
        const fragment = new URLSearchParams({ accessToken: session.accessToken, refreshToken: session.refreshToken, expiresIn: String(session.expiresIn), refreshExpiresAt: session.refreshExpiresAt })

        return `${this.baseUrl(state.returnPath, language)}/${ResultPage.SUCCESS}#${fragment}`
    }

    failure (input: FailedAuthorization): string {
        return this.errorUrl(this.baseUrl(input.state.returnPath), input.failure)
    }

    private async register (input: CompletedAuthorization): Promise<UserProps> {
        const { result, state, requestContext } = input
        const [firstName, ...rest] = (result.name ?? '').trim().split(/\s+/).filter(Boolean)
        const scope = Scope.system('social login: the user does not exist yet')

        const user = await this.createUser.execute({
            payload: {
                email: result.email,
                password: randomBytes(32).toString('base64url'),
                origin: state.provider,
                firstName,
                lastName: rest.join(' ') || undefined,
                preferences: withDefaultPreferences(undefined, requestContext?.situation),
            },
            scope,
        })

        if (getPersonalOrganization()) await this.ensurePersonalOrganization.execute({ actor: Actor.fromClaims({ userId: String(user._id) }).withProfile(user) })

        await this.events.publish<AuthEventPayload>({ type: AuthEventType.USER_REGISTERED, payload: { userId: String(user._id), provider: state.provider } })

        return user
    }

    private baseUrl (returnPath: string | undefined, language?: string): string {
        const prefix = this.options.localized === false ? '' : `/${language || 'en'}`

        return `${this.options.appUrl.replace(/\/$/, '')}${prefix}${returnPath ?? this.options.returnPath ?? '/login'}`
    }

    private errorUrl (base: string, message: string): string {
        return `${base}/${ResultPage.ERROR}?${new URLSearchParams({ message })}`
    }
}

export const registerLoginPurpose = (options: LoginPurposeOptions): void => oauthPurposes.register(new LoginPurposeHandler(options))
