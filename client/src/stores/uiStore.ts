import { create } from 'zustand';
import type { StructuredIntent } from '@/types';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant: 'info' | 'success' | 'warning' | 'error';
}

interface UiState {
  sidebarCollapsed: boolean;
  mobileNavOpen: boolean;
  socketStatus: 'connected' | 'connecting' | 'disconnected';
  isOnline: boolean;
  toasts: ToastItem[];
  recentCommands: string[];
  contextIntent: StructuredIntent | null;
  contextCommand: string | null;
  toggleSidebar: () => void;
  setMobileNavOpen: (open: boolean) => void;
  setSocketStatus: (status: 'connected' | 'connecting' | 'disconnected') => void;
  setIsOnline: (online: boolean) => void;
  addToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
  pushRecentCommand: (command: string) => void;
  setConversationContext: (command: string | null, intent: StructuredIntent | null) => void;
}

export const useUiStore = create<UiState>((set) => ({
  sidebarCollapsed: false,
  mobileNavOpen: false,
  socketStatus: 'disconnected',
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  toasts: [],
  recentCommands: JSON.parse(localStorage.getItem('intentos_recent_commands') ?? '[]') as string[],
  contextIntent: null,
  contextCommand: null,

  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setMobileNavOpen: (mobileNavOpen) => set({ mobileNavOpen }),
  setSocketStatus: (socketStatus) => set({ socketStatus }),
  setIsOnline: (isOnline) => set({ isOnline }),

  addToast: (toast) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { ...toast, id }] }));
    setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, 4500);
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  pushRecentCommand: (command) =>
    set((s) => {
      const next = [command, ...s.recentCommands.filter((c) => c !== command)].slice(0, 8);
      localStorage.setItem('intentos_recent_commands', JSON.stringify(next));
      return { recentCommands: next };
    }),

  setConversationContext: (contextCommand, contextIntent) =>
    set({ contextCommand, contextIntent }),
}));
