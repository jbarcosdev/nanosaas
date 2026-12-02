import { IndexSpec, MongoRepository, Scope } from '@common/db'
import { getDatabaseName } from '@common/config'
import { Collection } from '@common/db/collection'
import { Verification, VerificationProps } from '../entities'

export class VerificationRepository {
    public readonly _ = new MongoRepository<VerificationProps>({
        database: getDatabaseName,
        collection: Collection.VERIFICATIONS,
        scoped: true,
    })

    public async create (verification: Verification, scope: Scope): Promise<Verification> {
        const { _id, createdAt } = await this._.createOne({ payload: verification.toJSON(), scope })
        Object.assign(verification, { _id, createdAt })

        return verification
    }

    public async findBySecretHash (purpose: string, secretHash: string, scope: Scope): Promise<VerificationProps | null> {
        return await this._.findOne({ scope, where: { purpose, secretHash } })
    }

    public async findActive (purpose: string, subject: string, scope: Scope): Promise<VerificationProps | null> {
        return await this._.findOne({ scope, where: { purpose, subject, usedAt: null, invalidatedAt: null } as any, options: { sort: { createdAt: -1 } } as any })
    }

    public async countIssuedSince (purpose: string, subject: string, since: Date, scope: Scope): Promise<number> {
        return await this._.count({ scope, where: { purpose, subject, createdAt: { $gte: since } } as any })
    }

    public async oldestIssuedSince (purpose: string, subject: string, since: Date, scope: Scope): Promise<VerificationProps | null> {
        return await this._.findOne({ scope, where: { purpose, subject, createdAt: { $gte: since } } as any, options: { sort: { createdAt: 1 } } as any })
    }

    public async invalidateActive (purpose: string, subject: string, now: Date, scope: Scope): Promise<number> {
        return await this._.updateMany({ scope, where: { purpose, subject, usedAt: null, invalidatedAt: null } as any, payload: { invalidatedAt: now } })
    }

    public async invalidate (id: string, now: Date, scope: Scope): Promise<void> {
        await this._.updateMany({ scope, where: { _id: this._.parseId(id), invalidatedAt: null } as any, payload: { invalidatedAt: now } })
    }

    public async countAttempt (id: string, maxAttempts: number, scope: Scope): Promise<VerificationProps | null> {
        return await this._.patchOne({ scope, where: { _id: this._.parseId(id), usedAt: null, invalidatedAt: null, attempts: { $lt: maxAttempts } } as any, inc: { attempts: 1 } as any })
    }

    public async claim (id: string, now: Date, scope: Scope): Promise<VerificationProps | null> {
        return await this._.claimOne({ scope, where: { _id: this._.parseId(id), usedAt: null, invalidatedAt: null, expiresAt: { $gt: now } } as any, set: { usedAt: now } })
    }

    public async purge (olderThan: Date, scope: Scope): Promise<number> {
        return await this._.deleteMany({ scope, where: { createdAt: { $lt: olderThan } } as any })
    }
}

export const VERIFICATION_INDEXES: IndexSpec[] = [{
    collection: Collection.VERIFICATIONS,
    indexes: [
        { key: { purpose: 1, subject: 1, createdAt: -1 } },
        { key: { secretHash: 1 }, unique: true },
        { key: { createdAt: 1 } },
    ],
}]
