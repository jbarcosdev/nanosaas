import { ErrorMessage, HttpError, HttpStatus } from '@common/error'

export enum UserRole {
    ADMIN = 'admin',
    USER = 'user',
}

export class UserRoleCatalog {
    private readonly roles = new Set<string>(Object.values(UserRole))

    register (...roles: string[]): void {
        for (const role of roles) this.roles.add(role)
    }

    has (role: string): boolean {
        return this.roles.has(role)
    }

    toValue (role?: string): string | undefined {
        if (role === undefined || role === null) return undefined
        if (!this.has(role)) throw new HttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.INVALID_ENUM_VALUE, errorDetails: { value: role } })

        return role
    }
}

export const userRoles = new UserRoleCatalog()
