import { create } from 'zustand';
import * as SecureStore from 'expo-secure-store';
import { TOKEN_KEY } from '../api/client';
import * as AuthApi from '../api/auth';

interface User {
  id: string;
  email: string;
  name: string;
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

export const useAuthStore = create<AuthState>((set, get) => ({
  token: null,
  user: null,
  isAuthenticated: false,
  isLoading: true, // Starts true until session is restored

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
      if (token) {
        set({ token, isAuthenticated: true });
      }
    } catch {
      // SecureStore may fail on simulator — treat as not authenticated
    } finally {
      set({ isLoading: false });
    }
  },
}));
