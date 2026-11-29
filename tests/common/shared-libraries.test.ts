import { getCountry, getCurrency, getLanguage, getTimezone } from '@common/index'
import { jwt } from '@modules/authentication'
import { UserPassword, UserEmail } from '@modules/users'

describe('the libraries that nanosaas shares with the apps', () => {
    it('exports the lookups of country, currency, language and timezone', () => {
        expect(getCountry('PE')?.isoCode).toBe('PE')
        expect(getCurrency('PEN')?.isoCode).toBe('PEN')
        expect(getLanguage('es')?.isoCode).toBe('es')
        expect(getTimezone('America/Lima')?.countryCode).toBe('PE')
    })

    it('exports the jwt that signs the tokens', () => {
        expect(jwt.decode(jwt.sign({ a: 1 }, 'secret'))).toMatchObject({ a: 1 })
    })

    it('exports the value objects of the user', async () => {
        const hash = await UserPassword.create('A-real-pass1.')

        expect(await UserPassword.compare('A-real-pass1.', hash!)).toBe(true)
        expect(UserEmail).toBeDefined()
    })
})
