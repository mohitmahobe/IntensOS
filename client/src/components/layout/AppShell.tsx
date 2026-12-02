import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  BarChart3,
  Bell,
  Box,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  GitBranch,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  Settings,
  Shield,
  Terminal,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { connectSocket, disconnectSocket } from '@/lib/socket';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore } from '@/stores/uiStore';
import type { AppNotification, UserRole } from '@/types';
import { Badge } from '@/components/ui/Badge';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';

const navItems = [
  { to: '/dashboard', label: 'Overview', icon: LayoutDashboard },
  { to: '/command-center', label: 'AI Command Center', icon: Terminal, accent: true },
  { to: '/workflows', label: 'Workflows', icon: GitBranch },
  { to: '/products', label: 'Products', icon: Box },
  { to: '/transactions', label: 'Transactions', icon: CreditCard },
  { to: '/analytics', label: 'Analytics & Reports', icon: BarChart3 },
  { to: '/history', label: 'Execution History', icon: History },
  { to: '/team', label: 'Team & Permissions', icon: Users },
  { to: '/settings', label: 'Settings', icon: Settings },
];

const roleBadgeVariant: Record<UserRole, 'violet' | 'blue' | 'success' | 'default'> = {
  ADMIN: 'violet',
  MANAGER: 'blue',
  ANALYST: 'success',
  VIEWER: 'default',
};

export function AppShell() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, workspace, logout } = useAuthStore();
  const {
    sidebarCollapsed,
    mobileNavOpen,
    socketStatus,
    isOnline,
    toggleSidebar,
    setMobileNavOpen,
    setSocketStatus,
    setIsOnline,
    addToast,
  } = useUiStore();
  const [globalQuery, setGlobalQuery] = useState('');

  const { data: notifData } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => apiRequest<{ items: AppNotification[]; unreadCount: number }>('/notifications'),
    refetchInterval: 30000,
    enabled: Boolean(user),
  });

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    const sock = connectSocket(setSocketStatus);
    if (sock) {
      sock.on('workflow:completed', (wf: { workflowId?: string }) => {
        queryClient.invalidateQueries({ queryKey: ['workflows'] });
        queryClient.invalidateQueries({ queryKey: ['analytics'] });
        queryClient.invalidateQueries({ queryKey: ['audit-logs'] });
        if (wf?.workflowId) {
          addToast({
            variant: 'success',
            title: `Workflow ${wf.workflowId} verified`,
            description: 'Execution and state verification completed.',
          });
        }
      });
      sock.on('workflow:failed', () => {
        queryClient.invalidateQueries({ queryKey: ['workflows'] });
        queryClient.invalidateQueries({ queryKey: ['audit-logs'] });
      });
      sock.on('notification:created', () => {
        queryClient.invalidateQueries({ queryKey: ['notifications'] });
      });
    }

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      disconnectSocket();
    };
  }, [addToast, queryClient, setIsOnline, setSocketStatus]);

  const handleGlobalSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = globalQuery.trim();
    if (!q) return;
    if (/^P-\d+$/i.test(q)) {
      navigate(`/products/${q.toUpperCase()}`);
    } else if (/^TXN-/i.test(q)) {
      navigate(`/transactions/${q.toUpperCase()}`);
    } else {
      navigate(`/command-center?q=${encodeURIComponent(q)}`);
    }
    setGlobalQuery('');
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors on logout
    }
    disconnectSocket();
    logout();
    navigate('/login');
  };

  const unreadCount = notifData?.unreadCount ?? 0;

  return (
    <div className="flex min-h-screen bg-[#070A12] text-slate-100">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'hidden md:flex flex-col border-r border-slate-800/90 bg-[#0A0E19] transition-all duration-200',
          sidebarCollapsed ? 'w-[72px]' : 'w-64'
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-800/80 px-4">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <BrandLogo />
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <div className="text-sm font-bold tracking-tight text-white">IntentOS</div>
                <div className="truncate text-[10px] font-medium text-blue-400">
                  Stop Navigating. Start Achieving.
                </div>
              </div>
            )}
          </div>
          <button
            onClick={toggleSidebar}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
            aria-label="Toggle sidebar"
          >
            {sidebarCollapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-gradient-to-r from-blue-600/20 to-violet-600/15 text-blue-300 ring-1 ring-inset ring-blue-500/30'
                    : item.accent
                      ? 'text-slate-200 hover:bg-slate-800/70'
                      : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100'
                )
              }
            >
              <item.icon className={cn('h-4 w-4 shrink-0', item.accent && 'text-blue-400')} />
              {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
            </NavLink>
          ))}
        </nav>

        {!sidebarCollapsed && user && (
          <div className="border-t border-slate-800/80 p-3">
            <div className="rounded-xl border border-slate-800/90 bg-[#0D1322] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-200 truncate">{user.name}</span>
                <Badge variant={roleBadgeVariant[user.role]}>{user.role}</Badge>
              </div>
              <p className="mt-1 truncate text-[11px] text-slate-400">{user.email}</p>
            </div>
          </div>
        )}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div className="fixed inset-0 bg-black/70" onClick={() => setMobileNavOpen(false)} />
          <aside className="relative z-10 flex w-64 flex-col border-r border-slate-800 bg-[#0A0E19]">
            <div className="flex h-16 items-center justify-between border-b border-slate-800 px-4">
              <div className="flex items-center gap-2">
                <BrandLogo size="sm" />
                <span className="font-bold text-white">IntentOS</span>
              </div>
              <button
                onClick={() => setMobileNavOpen(false)}
                className="rounded p-1 text-slate-400 hover:text-white"
                aria-label="Close navigation"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 p-3">
              {navItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileNavOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium',
                      isActive
                        ? 'bg-blue-600/20 text-blue-300 ring-1 ring-blue-500/30'
                        : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                    )
                  }
                >
                  <item.icon className="h-4 w-4" />
                  <span>{item.label}</span>
                </NavLink>
              ))}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-slate-800/80 bg-[#070A12]/90 px-4 backdrop-blur-md lg:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileNavOpen(true)}
              className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white md:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden sm:flex items-center gap-2 rounded-lg border border-slate-800 bg-[#0D121F] px-3 py-1.5">
              <Shield className="h-3.5 w-3.5 text-blue-400" />
              <span className="text-xs font-medium text-slate-200 truncate max-w-[210px]">
                {workspace?.name ?? 'IntentOS Business Command Center'}
              </span>
            </div>
          </div>

          {/* Global Intent & Resource Search */}
          <form onSubmit={handleGlobalSearch} className="flex-1 max-w-md">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                value={globalQuery}
                onChange={(e) => setGlobalQuery(e.target.value)}
                placeholder="Jump by ID (P-101, TXN-1004) or type an intent..."
                className="h-9 w-full rounded-lg border border-slate-800 bg-[#0D121F] pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500/70 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
          </form>

          <div className="flex items-center gap-2.5">
            {/* Connection Status */}
            <div
              className={cn(
                'hidden lg:flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium',
                !isOnline
                  ? 'border-rose-500/40 bg-rose-950/30 text-rose-300'
                  : socketStatus === 'connected'
                    ? 'border-emerald-500/30 bg-emerald-950/20 text-emerald-300'
                    : 'border-amber-500/30 bg-amber-950/20 text-amber-300'
              )}
              title="Real-time API & Socket.IO Connection"
            >
              {!isOnline ? (
                <>
                  <WifiOff className="h-3 w-3" />
                  <span>Offline</span>
                </>
              ) : socketStatus === 'connected' ? (
                <>
                  <Wifi className="h-3 w-3" />
                  <span>Live Engine</span>
                </>
              ) : (
                <>
                  <Activity className="h-3 w-3" />
                  <span>API Ready</span>
                </>
              )}
            </div>

            {/* Notifications */}
            <button
              onClick={() => navigate('/notifications')}
              className="relative rounded-lg border border-slate-800 bg-[#0D121F] p-2 text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-bold text-white">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            {/* User & Role Pill */}
            {user && (
              <div className="hidden sm:flex items-center gap-2 rounded-lg border border-slate-800 bg-[#0D121F] px-2.5 py-1">
                <div className="text-right">
                  <div className="text-xs font-medium text-slate-200 leading-tight">{user.name}</div>
                  <div className="text-[10px] text-slate-400 leading-tight">{user.role}</div>
                </div>
                <Badge variant={roleBadgeVariant[user.role]} className="hidden xl:inline-flex">
                  {user.role}
                </Badge>
              </div>
            )}

            <button
              onClick={handleLogout}
              className="rounded-lg border border-slate-800 bg-[#0D121F] p-2 text-slate-400 hover:border-rose-500/40 hover:bg-rose-950/30 hover:text-rose-300 cursor-pointer"
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        {!isOnline && (
          <div className="border-b border-rose-500/40 bg-rose-950/40 px-4 py-2 text-center text-xs text-rose-200">
            Network connection lost. Pending mutations are protected with idempotency keys until connectivity resumes.
          </div>
        )}

        <main className="flex-1 p-4 lg:p-6">
          <ErrorBoundary>
            <Outlet />
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
}
