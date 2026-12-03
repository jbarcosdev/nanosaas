import { CreateUserUseCase, Params as CParams, Output as COutput } from './use-cases/create-user.use-case'
import { UpdateUserUseCase, Params as UParams, Output as UOutput } from './use-cases/update-user.use-case'
import { GetUserByIdUseCase, Params as GParams, Output as GOutput } from './use-cases/get-user-by-id.use-case'
import { ListUsersByPropsUseCase, Params as LParams, Output as LOutput } from './use-cases/list-users-by-props.use-case'
import { DeleteUserUseCase, Params as DParams, Output as DOutput } from './use-cases/delete-user.use-case'
import { ChangePasswordUseCase, Params as PParams, Output as POutput } from './use-cases/change-password.use-case'
import { DisableUserUseCase, Params as XParams, Output as XOutput } from './use-cases/disable-user.use-case'
import { EnableUserUseCase, Params as EParams, Output as EOutput } from './use-cases/enable-user.use-case'
import { SetUserAvatarUseCase, Params as SAParams, Output as SAOutput } from './use-cases/set-user-avatar.use-case'
import { RemoveUserAvatarUseCase, Params as RAParams, Output as RAOutput } from './use-cases/remove-user-avatar.use-case'
import { SyncExternalUserUseCase, Params as SEParams, Output as SEOutput } from './use-cases/sync-external-user.use-case'
import { GetUserByExternalIdUseCase, Params as BEParams, Output as BEOutput } from './use-cases/get-user-by-external-id.use-case'

export type { ExternalProfile } from './use-cases/sync-external-user.use-case'

export async function createUser (props: CParams): Promise<COutput> {
    const createUserUseCase = new CreateUserUseCase()
    return createUserUseCase.execute(props)
}

export async function updateUser (props: UParams): Promise<UOutput> {
    const updateUserUseCase = new UpdateUserUseCase()
    return updateUserUseCase.execute(props)
}

export async function getUserById (props: GParams): Promise<GOutput> {
    const getUserByIdUseCase = new GetUserByIdUseCase()
    return getUserByIdUseCase.execute(props)
}

export async function ListUsersByProps (props: LParams): Promise<LOutput> {
    const listUsersByPropsUseCase = new ListUsersByPropsUseCase()
    return listUsersByPropsUseCase.execute(props)
}

export async function deleteUser (props: DParams): Promise<DOutput> {
    const deleteUserUseCase = new DeleteUserUseCase()
    return deleteUserUseCase.execute(props)
}

export async function disableUser (props: XParams): Promise<XOutput> {
    const disableUserUseCase = new DisableUserUseCase()
    return disableUserUseCase.execute(props)
}

export async function enableUser (props: EParams): Promise<EOutput> {
    const enableUserUseCase = new EnableUserUseCase()
    return enableUserUseCase.execute(props)
}

export async function changePassword (props: PParams): Promise<POutput> {
    const changePasswordUseCase = new ChangePasswordUseCase()
    return changePasswordUseCase.execute(props)
}

export async function setUserAvatar (props: SAParams): Promise<SAOutput> {
    const setUserAvatarUseCase = new SetUserAvatarUseCase()
    return setUserAvatarUseCase.execute(props)
}

export async function removeUserAvatar (props: RAParams): Promise<RAOutput> {
    const removeUserAvatarUseCase = new RemoveUserAvatarUseCase()
    return removeUserAvatarUseCase.execute(props)
}

export async function syncExternalUser (props: SEParams): Promise<SEOutput> {
    const syncExternalUserUseCase = new SyncExternalUserUseCase()
    return syncExternalUserUseCase.execute(props)
}

export async function getUserByExternalId (props: BEParams): Promise<BEOutput> {
    const getUserByExternalIdUseCase = new GetUserByExternalIdUseCase()
    return getUserByExternalIdUseCase.execute(props)
}
