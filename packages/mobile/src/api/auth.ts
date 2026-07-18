import * as SecureStore from 'expo-secure-store';
import { api, TOKEN_KEY, REFRESH_TOKEN_KEY } from './client';

interface MobileAuthResult {
  user: {
    id: string;
    email: string;
    name: string | null;
    isAdmin: boolean;
  };
  accessToken: string;
  refreshToken: string;
}

export async function login(email: string, password: string): Promise<MobileAuthResult> {
  const response = await api.post<MobileAuthResult>('/auth/login', { email, password });
  const data = response.data;

  await SecureStore.setItemAsync(TOKEN_KEY, data.accessToken);
  await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, data.refreshToken);

  return data;
}

export async function register(email: string, password: string, name: string): Promise<MobileAuthResult> {
  const response = await api.post<MobileAuthResult>('/auth/register', { email, password, name });
  const data = response.data;

  await SecureStore.setItemAsync(TOKEN_KEY, data.accessToken);
  await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, data.refreshToken);

  return data;
}

export async function refresh(refreshToken: string): Promise<MobileAuthResult> {
  const response = await api.post<MobileAuthResult>('/auth/refresh', { refreshToken });
  const data = response.data;

  await SecureStore.setItemAsync(TOKEN_KEY, data.accessToken);
  await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, data.refreshToken);

  return data;
}

export async function logout(): Promise<void> {
  try {
    await api.post('/auth/logout');
  } catch {
    // Proceed with local cleanup even if API call fails
  } finally {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
    await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
  }
}
