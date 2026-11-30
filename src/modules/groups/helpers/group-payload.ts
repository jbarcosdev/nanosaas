import { BaseEntity } from '@common/base/base.entity'
import { cleanName } from '@modules/organizations/helpers/membership-guard'
import { GroupLimit } from '../entities'

export const cleanGroupName = (value: unknown): string => cleanName(value, GroupLimit.NAME_LENGTH)

export const cleanGroupDescription = (value: unknown): string | undefined => {
    if (value === undefined || value === null) return undefined

    return BaseEntity.toText(value as string)?.slice(0, GroupLimit.DESCRIPTION_LENGTH) ?? ''
}
