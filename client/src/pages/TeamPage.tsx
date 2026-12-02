import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Shield, Users } from 'lucide-react';
import { apiRequest, ApiClientError } from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore } from '@/stores/uiStore';
import type { UserRole } from '@/types';
import { Badge } from '@/components/ui/Badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Select } from '@/components/ui/Input';
import { Skeleton } from '@/components/ui/Skeleton';

interface TeamMember {
  userId: string;
  name: string;
  email: string;
  role: UserRole;
  title: string;
  permissions: string[];
}

interface RoleDef {
  role: UserRole;
  description: string;
  permissions: string[];
}

export default function TeamPage() {
  const queryClient = useQueryClient();
  const { user: currentUser, hasPermission } = useAuthStore();
  const { addToast } = useUiStore();

  const { data, isLoading } = useQuery({
    queryKey: ['team-users'],
    queryFn: () => apiRequest<{ users: TeamMember[]; roles: RoleDef[] }>('/users'),
  });

  const updateRoleMutation = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: UserRole }) =>
      apiRequest(`/users/${userId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['team-users'] });
      queryClient.invalidateQueries({ queryKey: ['audit-logs'] });
      addToast({ variant: 'success', title: 'Member role updated & audited' });
    },
    onError: (err) => {
      addToast({
        variant: 'error',
        title: 'Role update denied',
        description: err instanceof ApiClientError ? err.message : 'Unable to update role.',
      });
    },
  });

  const canManage = hasPermission('user:manage');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-white flex items-center gap-2">
          <Users className="h-5 w-5 text-blue-400" />
          Team &amp; Role-Based Access Control (RBAC)
        </h1>
        <p className="text-xs text-slate-400">
          Backend-enforced role hierarchy governing all IntentOS actions, mutations, and exports.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Workspace Members</CardTitle>
          {!canManage && (
            <Badge variant="default">Read-only (ADMIN required to edit roles)</Badge>
          )}
        </CardHeader>
        <CardContent>
          {isLoading || !data ? (
            <Skeleton className="h-44 w-full" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="pb-3 font-medium">Name</th>
                    <th className="pb-3 font-medium">Email</th>
                    <th className="pb-3 font-medium">Title</th>
                    <th className="pb-3 font-medium">Role</th>
                    <th className="pb-3 font-medium text-right">Permissions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {data.users.map((member) => (
                    <tr key={member.userId} className="hover:bg-slate-800/30">
                      <td className="py-3 font-medium text-slate-200">
                        {member.name}
                        {member.userId === currentUser?.userId && (
                          <span className="ml-2 text-[10px] text-blue-400">(You)</span>
                        )}
                      </td>
                      <td className="py-3 font-mono text-slate-400">{member.email}</td>
                      <td className="py-3 text-slate-300">{member.title}</td>
                      <td className="py-3">
                        {canManage && member.userId !== currentUser?.userId ? (
                          <Select
                            value={member.role}
                            onChange={(e) =>
                              updateRoleMutation.mutate({
                                userId: member.userId,
                                role: e.target.value as UserRole,
                              })
                            }
                          >
                            <option value="ADMIN">ADMIN</option>
                            <option value="MANAGER">MANAGER</option>
                            <option value="ANALYST">ANALYST</option>
                            <option value="VIEWER">VIEWER</option>
                          </Select>
                        ) : (
                          <Badge
                            variant={
                              member.role === 'ADMIN'
                                ? 'violet'
                                : member.role === 'MANAGER'
                                  ? 'blue'
                                  : member.role === 'ANALYST'
                                    ? 'success'
                                    : 'default'
                            }
                          >
                            {member.role}
                          </Badge>
                        )}
                      </td>
                      <td className="py-3 text-right font-mono text-slate-400">
                        {member.permissions.length} granted
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Role Definitions Matrix */}
      <div className="grid gap-4 md:grid-cols-2">
        {(data?.roles ?? []).map((r) => (
          <Card key={r.role}>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-violet-400" />
                <CardTitle>{r.role}</CardTitle>
              </div>
              <Badge variant="blue">{r.permissions.length} permissions</Badge>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-xs text-slate-400">{r.description}</p>
              <div className="flex flex-wrap gap-1.5">
                {r.permissions.map((perm) => (
                  <span
                    key={perm}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-[#080C17] px-2 py-0.5 font-mono text-[11px] text-slate-300"
                  >
                    <Check className="h-3 w-3 text-emerald-400" />
                    {perm}
                  </span>
                ))}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
