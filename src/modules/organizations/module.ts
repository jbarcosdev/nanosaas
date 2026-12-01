import { CreateOrganizationUseCase, Params as CParams, Output as COutput } from './use-cases/create-organization.use-case'
import { ListOrganizationsUseCase, Params as LParams, Output as LOutput } from './use-cases/list-organizations.use-case'
import { GetOrganizationUseCase, Params as GParams, Output as GOutput } from './use-cases/get-organization.use-case'
import { UpdateOrganizationUseCase, Params as UParams, Output as UOutput } from './use-cases/update-organization.use-case'
import { SetOrganizationAvatarUseCase, Params as SAParams, Output as SAOutput } from './use-cases/set-organization-avatar.use-case'
import { RemoveOrganizationAvatarUseCase, Params as RAParams, Output as RAOutput } from './use-cases/remove-organization-avatar.use-case'
import { DeleteOrganizationUseCase, Params as DParams, Output as DOutput } from './use-cases/delete-organization.use-case'
import { ListMembersUseCase, Params as MParams, Output as MOutput } from './use-cases/list-members.use-case'
import { ChangeMemberRoleUseCase, Params as RParams, Output as ROutput } from './use-cases/change-member-role.use-case'
import { RemoveMemberUseCase, Params as EParams, Output as EOutput } from './use-cases/remove-member.use-case'
import { CreateInvitationUseCase, Params as IParams, Output as IOutput } from './use-cases/create-invitation.use-case'
import { ListInvitationsUseCase, Params as VParams, Output as VOutput } from './use-cases/list-invitations.use-case'
import { RevokeInvitationUseCase, Params as KParams, Output as KOutput } from './use-cases/revoke-invitation.use-case'
import { LookupInvitationUseCase, Params as OParams, Output as OOutput } from './use-cases/lookup-invitation.use-case'
import { AcceptInvitationUseCase, Params as AParams, Output as AOutput } from './use-cases/accept-invitation.use-case'
import { ResolveOrganizationUseCase, Params as SParams, Output as SOutput } from './use-cases/resolve-organization.use-case'
import { EnsurePersonalOrganizationUseCase, Params as BParams, Output as BOutput } from './use-cases/ensure-personal-organization.use-case'
import { AssignMemberRolesUseCase, Params as ZParams, Output as ZOutput } from './use-cases/assign-member-roles.use-case'
import { AddOrganizationMemberUseCase, Params as XParams, Output as XOutput } from './use-cases/add-organization-member.use-case'
import { RemoveUserMembershipsUseCase, Params as TParams, Output as TOutput } from './use-cases/remove-user-memberships.use-case'
import { CreateManagedOrganizationUseCase, Params as MCParams, Output as MCOutput } from './use-cases/create-managed-organization.use-case'
import { GetManagedOrganizationUseCase, Params as MGParams, Output as MGOutput } from './use-cases/get-managed-organization.use-case'
import { ListManagedOrganizationsUseCase, Params as MLParams, Output as MLOutput } from './use-cases/list-managed-organizations.use-case'
import { UpdateManagedOrganizationUseCase, Params as MUParams, Output as MUOutput } from './use-cases/update-managed-organization.use-case'
import { DeleteManagedOrganizationUseCase, Params as MDParams, Output as MDOutput } from './use-cases/delete-managed-organization.use-case'
import { AcceptPendingInvitationsUseCase, Params as PIParams, Output as PIOutput } from './use-cases/accept-pending-invitations.use-case'
import { FindOrganizationByDomainUseCase, Params as FDParams, Output as FDOutput } from './use-cases/find-organization-by-domain.use-case'

export async function createOrganization (props: CParams = {} as CParams): Promise<COutput> {
    const useCase = new CreateOrganizationUseCase()
    return useCase.execute(props)
}

export async function listOrganizations (props: LParams = {} as LParams): Promise<LOutput> {
    const useCase = new ListOrganizationsUseCase()
    return useCase.execute(props)
}

export async function getOrganization (props: GParams = {} as GParams): Promise<GOutput> {
    const useCase = new GetOrganizationUseCase()
    return useCase.execute(props)
}

export async function updateOrganization (props: UParams = {} as UParams): Promise<UOutput> {
    const useCase = new UpdateOrganizationUseCase()
    return useCase.execute(props)
}

export async function deleteOrganization (props: DParams = {} as DParams): Promise<DOutput> {
    const useCase = new DeleteOrganizationUseCase()
    return useCase.execute(props)
}

export async function listOrganizationMembers (props: MParams = {} as MParams): Promise<MOutput> {
    const useCase = new ListMembersUseCase()
    return useCase.execute(props)
}

export async function changeMemberRole (props: RParams = {} as RParams): Promise<ROutput> {
    const useCase = new ChangeMemberRoleUseCase()
    return useCase.execute(props)
}

export async function addOrganizationMember (props: XParams = {} as XParams): Promise<XOutput> {
    const useCase = new AddOrganizationMemberUseCase()
    return useCase.execute(props)
}

export async function removeMember (props: EParams = {} as EParams): Promise<EOutput> {
    const useCase = new RemoveMemberUseCase()
    return useCase.execute(props)
}

export async function createInvitation (props: IParams = {} as IParams): Promise<IOutput> {
    const useCase = new CreateInvitationUseCase()
    return useCase.execute(props)
}

export async function listInvitations (props: VParams = {} as VParams): Promise<VOutput> {
    const useCase = new ListInvitationsUseCase()
    return useCase.execute(props)
}

export async function revokeInvitation (props: KParams = {} as KParams): Promise<KOutput> {
    const useCase = new RevokeInvitationUseCase()
    return useCase.execute(props)
}

export async function lookupInvitation (props: OParams = {} as OParams): Promise<OOutput> {
    const useCase = new LookupInvitationUseCase()
    return useCase.execute(props)
}

export async function acceptInvitation (props: AParams = {} as AParams): Promise<AOutput> {
    const useCase = new AcceptInvitationUseCase()
    return useCase.execute(props)
}

export async function resolveOrganization (props: SParams = {} as SParams): Promise<SOutput> {
    const useCase = new ResolveOrganizationUseCase()
    return useCase.execute(props)
}

export async function removeUserMemberships (props: TParams = {} as TParams): Promise<TOutput> {
    const useCase = new RemoveUserMembershipsUseCase()
    return useCase.execute(props)
}

export async function ensurePersonalOrganization (props: BParams): Promise<BOutput> {
    const useCase = new EnsurePersonalOrganizationUseCase()
    return useCase.execute(props)
}

export async function assignMemberRoles (props: ZParams): Promise<ZOutput> {
    const useCase = new AssignMemberRolesUseCase()
    return useCase.execute(props)
}

export async function setOrganizationAvatar (props: SAParams = {} as SAParams): Promise<SAOutput> {
    const useCase = new SetOrganizationAvatarUseCase()
    return useCase.execute(props)
}

export async function removeOrganizationAvatar (props: RAParams = {} as RAParams): Promise<RAOutput> {
    const useCase = new RemoveOrganizationAvatarUseCase()
    return useCase.execute(props)
}

export async function createManagedOrganization (props: MCParams): Promise<MCOutput> {
    const useCase = new CreateManagedOrganizationUseCase()
    return useCase.execute(props)
}

export async function getManagedOrganization (props: MGParams): Promise<MGOutput> {
    const useCase = new GetManagedOrganizationUseCase()
    return useCase.execute(props)
}

export async function listManagedOrganizations (props: MLParams): Promise<MLOutput> {
    const useCase = new ListManagedOrganizationsUseCase()
    return useCase.execute(props)
}

export async function updateManagedOrganization (props: MUParams): Promise<MUOutput> {
    const useCase = new UpdateManagedOrganizationUseCase()
    return useCase.execute(props)
}

export async function deleteManagedOrganization (props: MDParams): Promise<MDOutput> {
    const useCase = new DeleteManagedOrganizationUseCase()
    return useCase.execute(props)
}

export async function acceptPendingInvitations (props: PIParams): Promise<PIOutput> {
    const useCase = new AcceptPendingInvitationsUseCase()
    return useCase.execute(props)
}

export async function findOrganizationByDomain (props: FDParams): Promise<FDOutput> {
    const useCase = new FindOrganizationByDomainUseCase()
    return useCase.execute(props)
}
