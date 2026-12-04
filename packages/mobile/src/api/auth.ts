import * as SecureStore from 'expo-secure-store';
import { api, TOKEN_KEY, REFRESH_TOKEN_KEY } from './client';

export interface AuthResponse {
  user: {
    id: string;
    email: string;
    name: string;
  };
  accessToken: string;
  refreshToken: string;
}

export async function login(email: string, password: string): Promise<AuthResponse> {
  const response = await api.post<AuthResponse>('/auth/login', { email, password });
  const data = response.data;

  // Store tokens securely
  await SecureStore.setItemAsync(TOKEN_KEY, data.accessToken);
  await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, data.refreshToken);

  return data;
}

export async function register(email: string, password: string, name: string): Promise<AuthResponse> {
  const response = await api.post<AuthResponse>('/auth/register', { email, password, name });
  const data = response.data;

  // Store tokens securely
  await SecureStore.setItemAsync(TOKEN_KEY, data.accessToken);
  await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, data.refreshToken);

  return data;
}

export async function refresh(refreshToken: string): Promise<{ accessToken: string; refreshToken: string }> {
  const response = await api.post<{ accessToken: string; refreshToken: string }>(
    '/auth/refresh',
    { refreshToken },
  );
  return response.data;
}

export async function logout(): Promise<void> {
  try {
    const refreshToken = await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
    await api.post('/auth/logout', refreshToken ? { refreshToken } : {});
  } catch {
    // Proceed with local cleanup even if API call fails
  } finally {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
    await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
  }
}
