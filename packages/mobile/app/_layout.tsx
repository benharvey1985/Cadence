import { useEffect, useRef, createContext, useContext, useState } from 'react';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ActivityIndicator, View, StyleSheet } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useAuthStore } from '../src/store/auth';
import { database } from '../src/db';
import { syncDatabase } from '../src/db/sync';
import { setIsOnline as setClientOnline } from '../src/api/client';

// Initialize WatermelonDB database (singleton — import triggers adapter setup)
void database;

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 2,
      staleTime: 30_000,
      gcTime: 5 * 60_000,
    },
  },
});

// ---------------------------------------------------------------------------
// Offline context — provides online/offline status to all screens
// ---------------------------------------------------------------------------
interface OfflineContextValue {
  isOnline: boolean;
  isSyncing: boolean;
  triggerSync: () => Promise<void>;
}

const OfflineContext = createContext<OfflineContextValue>({
  isOnline: true,
  isSyncing: false,
  triggerSync: async () => {},
});

export function useOfflineStatus() {
  return useContext(OfflineContext);
}

// ---------------------------------------------------------------------------
// OfflineProvider — monitors connectivity and auto-syncs
// ---------------------------------------------------------------------------
function OfflineProvider({ children }: { children: React.ReactNode }) {
  const [isOnline, setIsOnline] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const wasOffline = useRef(false);

  useEffect(() => {
    // Subscribe to network state changes
    const unsubscribe = NetInfo.addEventListener((state) => {
      const online = state.isConnected ?? false;
      setIsOnline(online);
      setClientOnline(online);

      // Auto-sync when transitioning from offline → online
      if (online && wasOffline.current) {
        triggerSync();
      }

      wasOffline.current = !online;
    });

    // Initial sync on mount
    triggerSync();

    return () => unsubscribe();
  }, []);

  async function triggerSync() {
    if (isSyncing) return;
    setIsSyncing(true);
    try {
      await syncDatabase();
    } finally {
      setIsSyncing(false);
    }
  }

  return (
    <OfflineContext.Provider value={{ isOnline, isSyncing, triggerSync }}>
      {children}
    </OfflineContext.Provider>
  );
}

// ---------------------------------------------------------------------------
// AuthGuard — handles authentication state and redirects
// ---------------------------------------------------------------------------
function AuthGuard({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading, restoreSession } = useAuthStore();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    restoreSession();
  }, []);

  useEffect(() => {
    if (isLoading) return;

    const inAuthGroup = segments[0] === 'login';

    if (!isAuthenticated && !inAuthGroup) {
      router.replace('/login');
    } else if (isAuthenticated && inAuthGroup) {
      router.replace('/(tabs)/weekly');
    }
  }, [isAuthenticated, isLoading, segments]);

  if (isLoading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color="#2563eb" />
      </View>
    );
  }

  return <>{children}</>;
}

// ---------------------------------------------------------------------------
// Root layout
// ---------------------------------------------------------------------------
export default function RootLayout() {
  return (
    <QueryClientProvider client={queryClient}>
      <OfflineProvider>
        <AuthGuard>
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="login" options={{ headerShown: false }} />
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          </Stack>
        </AuthGuard>
      </OfflineProvider>
      <StatusBar style="dark" />
    </QueryClientProvider>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#ffffff',
  },
});
