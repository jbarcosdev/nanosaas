import { BaseEntity } from '@common/base/base.entity'

enum Status { ACTIVE = 'active', CLOSED = 'closed' }

describe('BaseEntity.toEnum', () => {
    it('answers with the message of the app when the value is not in the enum', () => {
        expect(() => BaseEntity.toEnum(Status, 'nope', '{{invalid_status_value}}')).toThrow(expect.objectContaining({ statusCode: 400, errorMessage: '{{invalid_status_value}}' }))
    })

    it('answers with the standard message by default', () => {
        expect(() => BaseEntity.toEnum(Status, 'nope')).toThrow(expect.objectContaining({ statusCode: 400, errorMessage: '{{invalid_enum_value}}' }))
    })

    it('returns the value when it is in the enum, and undefined when it is missing', () => {
        expect(BaseEntity.toEnum(Status, 'active')).toBe(Status.ACTIVE)
        expect(BaseEntity.toEnum(Status, undefined)).toBeUndefined()
    })
})
