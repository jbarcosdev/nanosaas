import { EmailProvider } from './email.provider'

export * from './email.provider'

let emailProvider: EmailProvider | undefined

export function setEmailProvider (provider?: EmailProvider): void {
    emailProvider = provider
}

export function getEmailProvider (): EmailProvider {
    if (!emailProvider) throw new Error('[Providers] No email provider configured, call setEmailProvider first')

    return emailProvider
}
