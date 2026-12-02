import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck, ExternalLink } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';
import type { AppNotification } from '@/types';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';

export default function NotificationsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data } = useQuery({
    queryKey: ['notifications'],
    queryFn: () =>
      apiRequest<{ items: AppNotification[]; unreadCount: number }>('/notifications'),
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/notifications/${id}/read`, { method: 'PATCH' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const markAllMutation = useMutation({
    mutationFn: () => apiRequest('/notifications/read-all', { method: 'PATCH' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const items = data?.items ?? [];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white flex items-center gap-2">
            <Bell className="h-5 w-5 text-blue-400" />
            Notifications Center
          </h1>
          <p className="text-xs text-slate-400">
            Real-time workflow alerts, RBAC permission denials, and verification events.
          </p>
        </div>

        {(data?.unreadCount ?? 0) > 0 && (
          <Button
            variant="secondary"
            size="sm"
            loading={markAllMutation.isPending}
            onClick={() => markAllMutation.mutate()}
          >
            <CheckCheck className="h-3.5 w-3.5" />
            Mark All Read
          </Button>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Activity Alerts ({items.length})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2.5">
          {items.length === 0 ? (
            <EmptyState
              icon={Bell}
              title="No notifications"
              description="Workflow completions, verification reports, and permission alerts will appear here."
            />
          ) : (
            items.map((n) => (
              <div
                key={n.notificationId}
                className="flex flex-col gap-2 rounded-xl border border-slate-800/90 bg-[#080C17] p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={
                        n.severity === 'success'
                          ? 'success'
                          : n.severity === 'error'
                            ? 'danger'
                            : n.severity === 'warning'
                              ? 'warning'
                              : 'blue'
                      }
                    >
                      {n.category}
                    </Badge>
                    <span className="text-sm font-semibold text-slate-100">{n.title}</span>
                    {!n.read && <span className="h-2 w-2 rounded-full bg-blue-500" />}
                  </div>
                  <p className="text-xs text-slate-300">{n.message}</p>
                  <p className="text-[11px] text-slate-500">{formatDateTime(n.createdAt)}</p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {n.link && (
                    <Button variant="outline" size="sm" onClick={() => navigate(n.link!)}>
                      Open <ExternalLink className="h-3 w-3" />
                    </Button>
                  )}
                  {!n.read && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => markReadMutation.mutate(n.notificationId)}
                    >
                      Mark read
                    </Button>
                  )}
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
