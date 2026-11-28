import { fromApiGatewayV2 } from '@common/http/lambda'

const event = (body: string | undefined, isBase64Encoded = false): any => ({ routeKey: 'POST /hooks', rawPath: '/hooks', headers: {}, body, isBase64Encoded })

describe('fromApiGatewayV2', () => {
    it('keeps the raw body next to the parsed one, for the signature of a webhook', () => {
        const raw = '{ "a": 1,  "b": [2] }'
        const request = fromApiGatewayV2(event(raw))

        expect(request.rawBody).toBe(raw)
        expect(request.body).toEqual({ a: 1, b: [2] })
    })

    it('decodes a base 64 body', () => {
        const raw = '{"a":"ñ"}'
        const request = fromApiGatewayV2(event(Buffer.from(raw).toString('base64'), true))

        expect(request.rawBody).toBe(raw)
        expect(request.body).toEqual({ a: 'ñ' })
    })

    it('answers an empty raw body and an empty object when there is no body', () => {
        const request = fromApiGatewayV2(event(undefined))

        expect(request.rawBody).toBe('')
        expect(request.body).toEqual({})
    })
})
