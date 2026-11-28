import { ObjectId } from 'mongodb'
import { TrackActivityUseCase } from '@modules/activities/use-cases/track-activity.use-case'
import { activityConfig, activityTypes } from '@modules/activities/helpers/activity-catalog'
import { subscribeActivityTracking } from '@modules/activities/helpers/activity-subscribers'
import { EventBus } from '@common/events'
import { RequestContext } from '@common/base/request-context'
import { fakeMongo } from '../support/fake-mongo-client'

jest.mock('@common/db', () => jest.requireActual('@common/db'))
jest.mock('@common/db/mongo-db.client', () => ({
    MongoClient: class {},
    getMongoDBClient: () => require('../support/fake-mongo-client').fakeMongo,
}))

const activities = () => fakeMongo.collection('activities')
const userId = new ObjectId().toHexString()
const organizationId = new ObjectId().toHexString()
const member: any = { userId, activeOrganizationId: organizationId, activeOrganizationRole: 'member', isAdmin: () => false }

describe('activities', () => {
    beforeEach(() => {
        fakeMongo.reset()
        activityConfig.retentionDays = undefined
    })

    it('tracks the activity of a user with the context of the request and the active organization', async () => {
        await new TrackActivityUseCase().execute({ actor: member, requestContext: RequestContext.fromJSON({ client: { app: { version: '1' } }, situation: { timezone: 'Asia/Dubai' }, request: { ip: '9.9.9.9' } }), payload: { type: 'user_login' } })

        const [doc] = activities().docs
        expect(String(doc.ownerId)).toBe(userId)
        expect(String(doc.organizationId)).toBe(organizationId)
        expect(doc.context).toEqual({ client: { app: { version: '1' } }, situation: { timezone: 'Asia/Dubai' }, request: { ip: '9.9.9.9' } })
        expect(doc.session).toBeUndefined()
        expect(doc.isAnonymous).toBeUndefined()
    })

    it('tracks an anonymous visitor', async () => {
        await new TrackActivityUseCase().execute({ payload: { type: 'page_view', pageUrl: '/pricing' } })

        expect(activities().docs[0]).toMatchObject({ isAnonymous: true, pageUrl: '/pricing' })
        expect(activities().docs[0].ownerId).toBeUndefined()
    })

    it('refuses a type that nobody registered and accepts one that the app registers', async () => {
        await expect(new TrackActivityUseCase().execute({ payload: { type: 'dance' } })).rejects.toMatchObject({ statusCode: 400 })

        activityTypes.register('dance')
        await new TrackActivityUseCase().execute({ payload: { type: 'dance' } })

        expect(activities().docs).toHaveLength(1)
    })

    it('sets an expiration when a retention is configured', async () => {
        activityConfig.retentionDays = 30
        const now = Date.parse('2026-11-28T00:00:00Z')
        await new TrackActivityUseCase(undefined, undefined, () => now).execute({ payload: { type: 'page_view' } })

        expect(activities().docs[0].expiresAt).toEqual(new Date(now + 30 * 24 * 60 * 60 * 1000))
    })

    it('records the events of the other modules through the bus, for the user and the organization of the event', async () => {
        const bus = new EventBus()
        subscribeActivityTracking({ events: bus })

        await bus.publish({ type: 'organization.created', payload: { organizationId, userId } })
        await bus.publish({ type: 'integration.created', payload: { integrationId: 'i', ownerId: userId, service: 'gmail' } })
        await bus.publish({ type: 'auth.login_failed', payload: {} })

        expect(activities().docs.map(doc => doc.type)).toEqual(['organization_created', 'integration_connected'])
        expect(String(activities().docs[0].organizationId)).toBe(organizationId)
        expect(activities().docs[1].properties).toEqual({ service: 'gmail' })
    })

    it('never breaks the event that is being published when tracking fails', async () => {
        const bus = new EventBus()
        subscribeActivityTracking({ events: bus, types: ['user_login'] })
        fakeMongo.reset()

        const result = await bus.publish({ type: 'auth.login_succeeded', payload: { userId: 'not-an-object-id' } })

        expect(result.errors).toHaveLength(0)
    })
})
