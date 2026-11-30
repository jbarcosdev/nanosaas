import { CreateGroupUseCase, Params as CParams, Output as COutput } from './use-cases/create-group.use-case'
import { ListGroupsUseCase, Params as LParams, Output as LOutput } from './use-cases/list-groups.use-case'
import { GetGroupUseCase, Params as GParams, Output as GOutput } from './use-cases/get-group.use-case'
import { UpdateGroupUseCase, Params as UParams, Output as UOutput } from './use-cases/update-group.use-case'
import { DeleteGroupUseCase, Params as DParams, Output as DOutput } from './use-cases/delete-group.use-case'
import { ListGroupMembersUseCase, Params as MParams, Output as MOutput } from './use-cases/list-group-members.use-case'
import { AddGroupMemberUseCase, Params as AParams, Output as AOutput } from './use-cases/add-group-member.use-case'
import { RemoveGroupMemberUseCase, Params as RParams, Output as ROutput } from './use-cases/remove-group-member.use-case'
import { ListGroupsOfUserUseCase, Params as OParams, Output as OOutput } from './use-cases/list-groups-of-user.use-case'
import { RemoveUserGroupsUseCase, Params as XParams, Output as XOutput } from './use-cases/remove-user-groups.use-case'

export async function createGroup (props: CParams = {} as CParams): Promise<COutput> {
    const useCase = new CreateGroupUseCase()
    return useCase.execute(props)
}

export async function listGroups (props: LParams = {} as LParams): Promise<LOutput> {
    const useCase = new ListGroupsUseCase()
    return useCase.execute(props)
}

export async function getGroup (props: GParams = {} as GParams): Promise<GOutput> {
    const useCase = new GetGroupUseCase()
    return useCase.execute(props)
}

export async function updateGroup (props: UParams = {} as UParams): Promise<UOutput> {
    const useCase = new UpdateGroupUseCase()
    return useCase.execute(props)
}

export async function deleteGroup (props: DParams = {} as DParams): Promise<DOutput> {
    const useCase = new DeleteGroupUseCase()
    return useCase.execute(props)
}

export async function listGroupMembers (props: MParams = {} as MParams): Promise<MOutput> {
    const useCase = new ListGroupMembersUseCase()
    return useCase.execute(props)
}

export async function addGroupMember (props: AParams = {} as AParams): Promise<AOutput> {
    const useCase = new AddGroupMemberUseCase()
    return useCase.execute(props)
}

export async function removeGroupMember (props: RParams = {} as RParams): Promise<ROutput> {
    const useCase = new RemoveGroupMemberUseCase()
    return useCase.execute(props)
}

export async function listGroupsOfUser (props: OParams = {} as OParams): Promise<OOutput> {
    const useCase = new ListGroupsOfUserUseCase()
    return useCase.execute(props)
}

export async function removeUserGroups (props: XParams = {} as XParams): Promise<XOutput> {
    const useCase = new RemoveUserGroupsUseCase()
    return useCase.execute(props)
}
