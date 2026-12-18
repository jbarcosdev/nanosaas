import { SendNotificationUseCase, Params as SParams, Output as SOutput } from './use-cases/send-notification.use-case'
import { ListNotificationsUseCase, Params as LParams, Output as LOutput } from './use-cases/list-notifications.use-case'
import { CountUnreadNotificationsUseCase, Params as CParams, Output as COutput } from './use-cases/count-unread-notifications.use-case'
import { MarkNotificationsReadUseCase, Params as MParams, Output as MOutput } from './use-cases/mark-notifications-read.use-case'
import { DismissNotificationUseCase, Params as DParams, Output as DOutput } from './use-cases/dismiss-notification.use-case'
import { GetNotificationPreferencesUseCase, Params as GParams, Output as GOutput } from './use-cases/get-notification-preferences.use-case'
import { UpdateNotificationPreferenceUseCase, Params as UParams, Output as UOutput } from './use-cases/update-notification-preference.use-case'

export async function sendNotification (props: SParams): Promise<SOutput> {
    const useCase = new SendNotificationUseCase()
    return useCase.execute(props)
}

export async function listNotifications (props: LParams): Promise<LOutput> {
    const useCase = new ListNotificationsUseCase()
    return useCase.execute(props)
}

export async function countUnreadNotifications (props: CParams): Promise<COutput> {
    const useCase = new CountUnreadNotificationsUseCase()
    return useCase.execute(props)
}

export async function markNotificationsRead (props: MParams): Promise<MOutput> {
    const useCase = new MarkNotificationsReadUseCase()
    return useCase.execute(props)
}

export async function dismissNotification (props: DParams): Promise<DOutput> {
    const useCase = new DismissNotificationUseCase()
    return useCase.execute(props)
}

export async function getNotificationPreferences (props: GParams): Promise<GOutput> {
    const useCase = new GetNotificationPreferencesUseCase()
    return useCase.execute(props)
}

export async function updateNotificationPreference (props: UParams): Promise<UOutput> {
    const useCase = new UpdateNotificationPreferenceUseCase()
    return useCase.execute(props)
}
