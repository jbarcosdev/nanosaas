import bcrypt from 'bcryptjs'

export class UserPassword {
    private static readonly SALT_ROUNDS = 10

    private constructor () {}

    public static validateFormat (password: string): boolean {
        const re = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&.])[A-Za-z\d@$!%*?&.]{8,}$/
        return re.test(password)
    }

    public static async create (password: string | undefined): Promise<string | undefined> {
        if (!password) return undefined


        return bcrypt.hash(password.trim(), this.SALT_ROUNDS)
    }

    public static async compare (password: string, hash: string): Promise<boolean> {
        return bcrypt.compare(password, hash)
    }

    public static isHashed (password: string): boolean {
        return password.length === 60 && password.startsWith('$2')
    }
}
