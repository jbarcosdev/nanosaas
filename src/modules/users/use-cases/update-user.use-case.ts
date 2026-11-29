import { BaseUseCase, BaseUseCaseParams } from '@common/base/base.use-case'
import { Scope } from '@common/db'
import { UserRepository } from '../repositories'
import { User, UserProps } from '../entities'
import { ErrorMessage, HttpStatus } from '@common/error'

const REQUIRED_FIELDS = ['_id', 'email']

export interface Params extends BaseUseCaseParams {
    id: string
    payload?: UserProps
    unset?: string[]
}

export type Output = UserProps

export class UpdateUserUseCase extends BaseUseCase<Params, Output> {
    constructor (private readonly userRepository = new UserRepository()) {
        super()
    }

    async execute (params: Params): Promise<Output> {
        const { payload, id, actor, unset } = params

        if ((!payload || Object.keys(payload).length === 0) && !unset?.length) {
            throw new Error('Payload is required for updating user')
        }

        if (payload && 'password' in payload) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.PASSWORD_CANNOT_BE_CHANGED })

        const user = await User.create({ ...payload, _id: id })

        for (const path of this.readUnset(unset)) user.clearedFields[path] = ''

        this.logger.info({ userId: id }, '[Users] Updating user')

        const result = await this.userRepository.update(user, params.scope ?? Scope.self(actor))

        if (!result) this.throwHttpError({ statusCode: HttpStatus.NOT_FOUND, errorMessage: ErrorMessage.RESOURCE_NOT_FOUND })

        return result
    }

    private readUnset (unset?: string[]): string[] {
        if (unset === undefined) return []
        if (!Array.isArray(unset) || unset.some(path => typeof path !== 'string' || !path.trim())) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.FIELD_CANNOT_BE_REMOVED, errorDetails: { unset } })

        for (const path of unset) {
            const [root] = path.split('.')
            if (root === 'password') this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.PASSWORD_CANNOT_BE_CHANGED })
            if (REQUIRED_FIELDS.includes(root)) this.throwHttpError({ statusCode: HttpStatus.BAD_REQUEST, errorMessage: ErrorMessage.FIELD_CANNOT_BE_REMOVED, errorDetails: { path } })
        }

        return unset
    }
}
