import { Membership, Organization } from '@modules/organizations'
import { cleanDomains, domainOfEmail } from '@modules/organizations/helpers/domains'

describe('domains of an organization', () => {
    it('lowercases, drops the at sign and removes duplicates', () => {
        expect(cleanDomains(['@Mesa.com', 'mesa.com', ' Casa-Alba.com.ec '])).toEqual(['mesa.com', 'casa-alba.com.ec'])
    })

    it('answers nothing for no domains and refuses what is not a domain', () => {
        expect(cleanDomains(undefined)).toBeUndefined()
        expect(cleanDomains([])).toBeUndefined()
        expect(() => cleanDomains('mesa.com')).toThrow()
        expect(() => cleanDomains(['mesa'])).toThrow()
        expect(() => cleanDomains(['mesa.com/path'])).toThrow()
        expect(() => cleanDomains([42])).toThrow()
    })

    it('takes the domain of an email', () => {
        expect(domainOfEmail('Ana@Mesa.COM')).toBe('mesa.com')
        expect(domainOfEmail('nobody')).toBeUndefined()
        expect(domainOfEmail('ana@')).toBeUndefined()
        expect(domainOfEmail(undefined)).toBeUndefined()
    })

    it('keeps the origin of an organization and of a membership', () => {
        const organization = Organization.fromJSON({ name: 'Mesa', source: 'panel', externalId: 'cust-1', domains: ['Mesa.com'] }).toJSON()
        const membership = Membership.fromJSON({ source: 'domain' }).toJSON()

        expect(organization).toMatchObject({ source: 'panel', externalId: 'cust-1', domains: ['mesa.com'] })
        expect(membership.source).toBe('domain')
    })
})
