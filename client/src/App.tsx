import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';
import type { AuthUser, Workspace } from '@/types';
import { AppShell } from '@/components/layout/AppShell';
import { ToastContainer } from '@/components/ui/ToastContainer';
import { Skeleton } from '@/components/ui/Skeleton';

const LoginPage = lazy(() => import('@/pages/LoginPage'));
const RegisterPage = lazy(() => import('@/pages/RegisterPage'));
const DashboardPage = lazy(() => import('@/pages/DashboardPage'));
const CommandCenterPage = lazy(() => import('@/pages/CommandCenterPage'));
const WorkflowsPage = lazy(() => import('@/pages/WorkflowsPage'));
const WorkflowDetailPage = lazy(() => import('@/pages/WorkflowDetailPage'));
const ProductsPage = lazy(() => import('@/pages/ProductsPage'));
const ProductDetailPage = lazy(() => import('@/pages/ProductDetailPage'));
const TransactionsPage = lazy(() => import('@/pages/TransactionsPage'));
const TransactionDetailPage = lazy(() => import('@/pages/TransactionDetailPage'));
const AnalyticsPage = lazy(() => import('@/pages/AnalyticsPage'));
const HistoryPage = lazy(() => import('@/pages/HistoryPage'));
const TeamPage = lazy(() => import('@/pages/TeamPage'));
const SettingsPage = lazy(() => import('@/pages/SettingsPage'));
const NotificationsPage = lazy(() => import('@/pages/NotificationsPage'));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function PageLoader() {
  return (
    <div className="space-y-4 p-6">
      <Skeleton className="h-10 w-64" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, token, isHydrated } = useAuthStore();
  if (!isHydrated && token) {
    return <PageLoader />;
  }
  if (!user && !token) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

function AuthHydrator({ children }: { children: React.ReactNode }) {
  const { token, setAuth, setWorkspace, setHydrated, logout } = useAuthStore();

  useEffect(() => {
    let active = true;
    async function hydrate() {
      if (!token) {
        setHydrated(true);
        return;
      }
      try {
        const res = await apiRequest<{ user: AuthUser; workspace: Workspace }>('/auth/me');
        if (!active) return;
        setAuth(res.user, token, res.workspace);
        if (res.workspace) setWorkspace(res.workspace);
      } catch {
        if (!active) return;
        logout();
      }
    }
    void hydrate();
    return () => {
      active = false;
    };
  }, [logout, setAuth, setHydrated, setWorkspace, token]);

  return <>{children}</>;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthHydrator>
          <Suspense fallback={<PageLoader />}>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route
                element={
                  <ProtectedRoute>
                    <AppShell />
                  </ProtectedRoute>
                }
              >
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/command-center" element={<CommandCenterPage />} />
                <Route path="/workflows" element={<WorkflowsPage />} />
                <Route path="/workflows/:id" element={<WorkflowDetailPage />} />
                <Route path="/products" element={<ProductsPage />} />
                <Route path="/products/:id" element={<ProductDetailPage />} />
                <Route path="/transactions" element={<TransactionsPage />} />
                <Route path="/transactions/:id" element={<TransactionDetailPage />} />
                <Route path="/analytics" element={<AnalyticsPage />} />
                <Route path="/history" element={<HistoryPage />} />
                <Route path="/team" element={<TeamPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="/notifications" element={<NotificationsPage />} />
              </Route>
              <Route path="*" element={<Navigate to="/command-center" replace />} />
            </Routes>
          </Suspense>
          <ToastContainer />
        </AuthHydrator>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
