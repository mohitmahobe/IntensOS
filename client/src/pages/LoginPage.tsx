import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Lock, Mail, ShieldCheck, UserCheck } from 'lucide-react';
import { apiRequest, ApiClientError } from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore } from '@/stores/uiStore';
import type { AuthUser, UserRole } from '@/types';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { BrandLogo } from '@/components/ui/BrandLogo';

const loginSchema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

type LoginForm = z.infer<typeof loginSchema>;

interface DemoAccount {
  role: UserRole;
  email: string;
  name: string;
  summary: string;
}

const DEMO_PASSWORD_DEFAULT = 'IntentOS@2026!';

export default function LoginPage() {
  const navigate = useNavigate();
  const { setAuth } = useAuthStore();
  const { addToast } = useUiStore();
  const [serverError, setServerError] = useState<string | null>(null);
  const [demoLoadingRole, setDemoLoadingRole] = useState<string | null>(null);

  const { data: demoInfo } = useQuery({
    queryKey: ['demo-accounts'],
    queryFn: () =>
      apiRequest<{ enabled: boolean; accounts: DemoAccount[] }>('/auth/demo-accounts'),
    retry: 5,
    retryDelay: 800,
  });

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
  });

  const performLogin = async (values: LoginForm) => {
    setServerError(null);
    try {
      const res = await apiRequest<{ token: string; user: AuthUser }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(values),
      });
      setAuth(res.user, res.token);
      addToast({
        variant: 'success',
        title: `Signed in as ${res.user.name}`,
        description: `Active RBAC Role: ${res.user.role}`,
      });
      navigate('/command-center');
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Unable to sign in. Please check credentials.';
      setServerError(msg);
    }
  };

  const handleDemoLogin = async (account: DemoAccount) => {
    setDemoLoadingRole(account.role);
    setValue('email', account.email);
    setValue('password', DEMO_PASSWORD_DEFAULT);
    await performLogin({ email: account.email, password: DEMO_PASSWORD_DEFAULT });
    setDemoLoadingRole(null);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#060912] px-4 py-10">
      <div className="grid w-full max-w-5xl gap-8 lg:grid-cols-12">
        {/* Left Hero / Login Form */}
        <div className="rounded-2xl border border-slate-800/90 bg-[#0B101D] p-7 shadow-2xl lg:col-span-6">
          <div className="flex items-center gap-3">
            <BrandLogo size="lg" />
            <div>
              <h1 className="text-xl font-bold tracking-tight text-white">IntentOS</h1>
              <p className="text-xs font-medium text-blue-400">Stop Navigating. Start Achieving.</p>
            </div>
          </div>

          <h2 className="mt-7 text-lg font-semibold text-slate-100">
            Sign in to Business Command Center
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Express goals in natural language and execute verified workflows with RBAC governance.
          </p>

          {serverError && (
            <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-200">
              {serverError}
            </div>
          )}

          <form onSubmit={handleSubmit(performLogin)} className="mt-6 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Email</label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <Input
                  type="email"
                  placeholder="admin@intentos.demo"
                  className="pl-9"
                  {...register('email')}
                />
              </div>
              {errors.email && (
                <p className="mt-1 text-xs text-rose-400">{errors.email.message}</p>
              )}
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Password</label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <Input
                  type="password"
                  placeholder="Enter your password"
                  className="pl-9"
                  {...register('password')}
                />
              </div>
              {errors.password && (
                <p className="mt-1 text-xs text-rose-400">{errors.password.message}</p>
              )}
            </div>

            <Button type="submit" className="w-full" size="lg" loading={isSubmitting}>
              Sign In
              <ArrowRight className="h-4 w-4" />
            </Button>
          </form>

          <p className="mt-5 text-center text-xs text-slate-400">
            New to IntentOS?{' '}
            <Link to="/register" className="font-medium text-blue-400 hover:text-blue-300">
              Create a workspace account
            </Link>
          </p>
        </div>

        {/* Right: Hackathon Try Demo Role Switcher */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-800/90 bg-gradient-to-b from-[#0E1426] to-[#0A0E19] p-7 lg:col-span-6">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-blue-500/30 bg-blue-500/10 px-3 py-1 text-[11px] font-medium text-blue-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              SNH 26 Evaluation Sandbox
            </div>
            <h3 className="mt-4 text-lg font-semibold text-white">Try Demo by RBAC Role</h3>
            <p className="mt-1 text-xs text-slate-400">
              One-click sign in to test all 4 permission tiers, workflow approvals, denial logging,
              and database state verification. Demo password:{' '}
              <code className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-200">
                {DEMO_PASSWORD_DEFAULT}
              </code>
            </p>

            <div className="mt-5 space-y-3">
              {(demoInfo?.accounts ?? []).map((acct) => (
                <button
                  key={acct.role}
                  type="button"
                  onClick={() => handleDemoLogin(acct)}
                  disabled={demoLoadingRole !== null}
                  className="group flex w-full items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0A0F1D]/90 p-3.5 text-left transition-all hover:border-blue-500/50 hover:bg-[#10182E] cursor-pointer disabled:opacity-60"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-100">{acct.name}</span>
                      <Badge
                        variant={
                          acct.role === 'ADMIN'
                            ? 'violet'
                            : acct.role === 'MANAGER'
                              ? 'blue'
                              : acct.role === 'ANALYST'
                                ? 'success'
                                : 'default'
                        }
                      >
                        {acct.role}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-slate-400">{acct.summary}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-slate-500">{acct.email}</p>
                  </div>
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-700/80 bg-slate-900 text-slate-300 group-hover:border-blue-500/50 group-hover:text-blue-300">
                    {demoLoadingRole === acct.role ? (
                      <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-blue-400 border-t-transparent" />
                    ) : (
                      <UserCheck className="h-4 w-4" />
                    )}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="mt-6 rounded-xl border border-slate-800/80 bg-[#070B14] p-3.5 text-[11px] text-slate-400">
            <strong className="text-slate-200">Security Guarantee:</strong> Every action is
            validated against the backend Action Registry and RBAC middleware. Demo accounts are
            disabled automatically when <code className="text-slate-300">NODE_ENV=production</code>.
          </div>
        </div>
      </div>
    </div>
  );
}
