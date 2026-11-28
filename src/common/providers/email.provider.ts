export enum EmailTemplate {
    PASSWORD_RESET = 'password_reset',
    ORGANIZATION_INVITATION = 'organization_invitation',
}

export interface EmailMessage {
    to: string
    template: EmailTemplate
    language?: string
    data: Record<string, unknown>
}

export interface EmailProvider {
    send (message: EmailMessage): Promise<void>
}
