import { create } from 'zustand';
import * as SecureStore from 'expo-secure-store';
import { api, TOKEN_KEY } from '../api/client';
import * as AuthApi from '../api/auth';

interface User {
  id: string;
  email: string;
  name: string | null;
}

interface AuthState {
  token: string | null;
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;

  setToken: (token: string | null) => void;
  setUser: (user: User | null) => void;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, name: string) => Promise<void>;
  logout: () => Promise<void>;
  restoreSession: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => ({
  token: null,
  user: null,
  isAuthenticated: false,
  isLoading: true,

  setToken: (token: string | null) => {
    set({ token, isAuthenticated: !!token });
  },

  setUser: (user: User | null) => {
    set({ user });
  },

  login: async (email: string, password: string) => {
    const data = await AuthApi.login(email, password);
    set({
      token: data.accessToken,
      user: data.user,
      isAuthenticated: true,
    });
  },

  register: async (email: string, password: string, name: string) => {
    const data = await AuthApi.register(email, password, name);
    set({
      token: data.accessToken,
      user: data.user,
      isAuthenticated: true,
    });
  },

  logout: async () => {
    await AuthApi.logout();
    set({
      token: null,
      user: null,
      isAuthenticated: false,
    });
  },

  restoreSession: async () => {
    try {
      const token = await SecureStore.getItemAsync(TOKEN_KEY);
      if (!token) {
        set({ isLoading: false });
        return;
      }

      set({ token, isAuthenticated: true });

      // Validate the stored token against the server
      try {
        const res = await api.get<{ id: string; email: string; name: string | null; isAdmin: boolean }>('/auth/me', { skipAuth: false });
        set({ user: res.data });
      } catch {
        // Token is invalid or expired — clear it
        await SecureStore.deleteItemAsync(TOKEN_KEY);
        set({ token: null, isAuthenticated: false });
      }
    } catch {
      // SecureStore may fail on simulator — treat as not authenticated
    } finally {
      set({ isLoading: false });
    }
  },
}));
