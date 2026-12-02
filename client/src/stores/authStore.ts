import { create } from 'zustand';
import type { AuthUser, Workspace } from '@/types';

interface AuthState {
  user: AuthUser | null;
  workspace: Workspace | null;
  token: string | null;
  isHydrated: boolean;
  setAuth: (user: AuthUser, token: string, workspace?: Workspace | null) => void;
  setWorkspace: (workspace: Workspace) => void;
  setHydrated: (hydrated: boolean) => void;
  logout: () => void;
  hasPermission: (permission: string) => boolean;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  workspace: null,
  token: localStorage.getItem('intentos_token'),
  isHydrated: false,

  setAuth: (user, token, workspace = null) => {
    localStorage.setItem('intentos_token', token);
    set({ user, token, workspace: workspace ?? get().workspace, isHydrated: true });
  },

  setWorkspace: (workspace) => set({ workspace }),

  setHydrated: (isHydrated) => set({ isHydrated }),

  logout: () => {
    localStorage.removeItem('intentos_token');
    set({ user: null, token: null, workspace: null, isHydrated: true });
  },

  hasPermission: (permission) => {
    const user = get().user;
    if (!user) return false;
    return user.permissions?.includes(permission) ?? false;
  },
}));
