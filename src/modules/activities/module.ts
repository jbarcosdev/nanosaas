import { normalizeParams } from '@common/base/params'
import { TrackActivityUseCase, Params as TParams, Output as TOutput } from './use-cases/track-activity.use-case'
import { ListActivitiesUseCase, Params as LParams, Output as LOutput } from './use-cases/list-activities.use-case'
import { trackActivitySafely } from './helpers/activity-subscribers'

export async function trackActivity (props: TParams): Promise<void> {
    await trackActivitySafely(props)
}

export async function trackActivityStrict (props: TParams): Promise<TOutput> {
    const useCase = new TrackActivityUseCase()
    return useCase.execute(normalizeParams(props))
}

export async function listActivities (props: LParams): Promise<LOutput> {
    const useCase = new ListActivitiesUseCase()
    return useCase.execute(normalizeParams(props))
}
