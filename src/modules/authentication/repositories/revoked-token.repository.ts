import { MongoRepository, Scope } from '@common/db'
import { getDatabaseName } from '@common/config'
import { RevokedToken, RevokedTokenProps } from '../entities'
import { Collection } from '@common/db/collection'

export class RevokedTokenRepository {
    public readonly _ = new MongoRepository<RevokedTokenProps>({
        database: getDatabaseName,
        collection: Collection.REVOKED_TOKENS,
        scoped: true,
    })

    public async create (token: RevokedToken, scope: Scope): Promise<RevokedToken> {
        const { _id, ownerId, createdAt, createdBy } = await this._.createOne({ payload: token.toJSON(), scope })
        Object.assign(token, { _id, ownerId, createdAt, createdBy })
        return token
    }

    public async findByJti (jti: string, scope: Scope): Promise<RevokedTokenProps | null> {
        return await this._.findOne({ scope, where: { jti } })
    }
}
