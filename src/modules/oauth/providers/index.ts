import { GoogleOAuthProvider } from './google.provider'
import { GitHubOAuthProvider } from './github.provider'
import { MicrosoftOAuthProvider } from './microsoft.provider'
import { OAuthProviderRegistry } from './oauth-provider'

export * from './google.provider'
export * from './github.provider'
export * from './microsoft.provider'
export * from './oauth-provider'
export * from './oauth2.provider'
export * from './generic.provider'

export const oauthProviders = new OAuthProviderRegistry()

export const registerDefaultOAuthProviders = (): void => {
    oauthProviders.register(new GoogleOAuthProvider())
    oauthProviders.register(new MicrosoftOAuthProvider())
    oauthProviders.register(new GitHubOAuthProvider())
}

registerDefaultOAuthProviders()
