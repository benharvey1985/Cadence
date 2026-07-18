import { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  TouchableOpacity,
  RefreshControl,
  Alert,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { api } from '../src/api/client';

interface User {
  id: string;
  name: string;
  email: string;
}

interface ClubMember {
  id: string;
  clubId: string;
  userId: string;
  role: string;
  user: User;
}

interface ClubDetail {
  id: string;
  name: string;
  description: string | null;
  createdBy: string;
  isPublic: boolean;
  memberCount: number;
  createdAt: string;
  updatedAt: string;
  creator: User;
  members: ClubMember[];
}

interface LeaderboardEntry {
  userId: string;
  totalDistance: string;
  runCount: number;
  userName: string;
  userEmail: string;
}

export default function ClubDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  const [club, setClub] = useState<ClubDetail | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefetching, setIsRefetching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  const loadData = useCallback(async (quiet = false) => {
    if (!id) return;
    if (!quiet) setIsLoading(true);
    setError(null);
    try {
      const [clubRes, lbRes] = await Promise.all([
        api.get<ClubDetail>(`/clubs/${id}`),
        api.get<LeaderboardEntry[]>(`/clubs/${id}/leaderboard`),
      ]);
      setClub(clubRes.data);
      setLeaderboard(lbRes.data);
    } catch (err: unknown) {
      const msg = err && typeof err === 'object' && 'message' in err
        ? (err as { message: string }).message
        : 'Failed to load club';
      setError(msg);
    } finally {
      setIsLoading(false);
      setIsRefetching(false);
    }
  }, [id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRefresh = useCallback(async () => {
    setIsRefetching(true);
    await loadData(true);
  }, [loadData]);

  const handleJoin = useCallback(async () => {
    if (!id) return;
    setJoining(true);
    try {
      await api.post(`/clubs/${id}/members`, {});
      Alert.alert('Success', 'Joined club!');
      loadData(true);
    } catch (err: unknown) {
      const msg = err && typeof err === 'object' && 'message' in err
        ? (err as { message: string }).message
        : 'Failed to join club';
      Alert.alert('Error', msg);
    } finally {
      setJoining(false);
    }
  }, [id, loadData]);

  if (isLoading) {
    return (
      <View style={styles.container}>
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color="#2563eb" />
          <Text style={styles.stateText}>Loading club...</Text>
        </View>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.container}>
        <View style={styles.centerState}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={() => loadData()}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  if (!club) return null;

  return (
    <ScrollView
      style={styles.container}
      refreshControl={
        <RefreshControl refreshing={isRefetching} onRefresh={handleRefresh} />
      }
    >
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backLink}>
          <Text style={styles.backLinkText}>← Back</Text>
        </TouchableOpacity>

        <View style={styles.titleRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{club.name}</Text>
            <Text style={styles.meta}>
              Created by {club.creator.name} · {club.memberCount} member
              {club.memberCount !== 1 ? 's' : ''} · {club.isPublic ? 'Public' : 'Private'}
            </Text>
          </View>
          {club.isPublic && (
            <TouchableOpacity
              style={styles.joinButton}
              onPress={handleJoin}
              disabled={joining}
            >
              <Text style={styles.joinButtonText}>
                {joining ? '...' : 'Join'}
              </Text>
            </TouchableOpacity>
          )}
        </View>

        {club.description && (
          <Text style={styles.description}>{club.description}</Text>
        )}
      </View>

      {/* Members Section */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>
          Members ({club.members.length})
        </Text>
        {club.members.map((m) => (
          <View key={m.id} style={styles.memberRow}>
            <Text style={styles.memberName}>{m.user.name}</Text>
            {m.role === 'admin' && (
              <View style={styles.adminBadge}>
                <Text style={styles.adminBadgeText}>Admin</Text>
              </View>
            )}
          </View>
        ))}
      </View>

      {/* Leaderboard Section */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Monthly Leaderboard</Text>
        {leaderboard.length === 0 ? (
          <Text style={styles.emptyText}>No workouts logged this month yet.</Text>
        ) : (
          <View style={styles.leaderboard}>
            {/* Header row */}
            <View style={styles.lbHeaderRow}>
              <Text style={[styles.lbHeaderCell, { width: 32 }]}>#</Text>
              <Text style={[styles.lbHeaderCell, { flex: 1 }]}>Runner</Text>
              <Text style={[styles.lbHeaderCell, { width: 80, textAlign: 'right' }]}>Distance</Text>
              <Text style={[styles.lbHeaderCell, { width: 50, textAlign: 'right' }]}>Runs</Text>
            </View>
            {leaderboard.map((entry, index) => (
              <View key={entry.userId} style={styles.lbRow}>
                <Text style={[styles.lbCell, styles.rankCell]}>{index + 1}</Text>
                <Text style={[styles.lbCell, { flex: 1 }]}>{entry.userName}</Text>
                <Text style={[styles.lbCell, { width: 80, textAlign: 'right' }]}>
                  {Number(entry.totalDistance).toFixed(1)} km
                </Text>
                <Text style={[styles.lbCell, { width: 50, textAlign: 'right' }]}>
                  {entry.runCount}
                </Text>
              </View>
            ))}
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f9fafb',
  },
  centerState: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    backgroundColor: '#f9fafb',
    flex: 1,
  },
  stateText: {
    fontSize: 14,
    color: '#6b7280',
    marginTop: 12,
  },
  errorText: {
    fontSize: 14,
    color: '#dc2626',
    textAlign: 'center',
    marginBottom: 16,
  },
  retryButton: {
    backgroundColor: '#2563eb',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
  },
  retryText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '600',
  },
  header: {
    backgroundColor: '#ffffff',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
  },
  backLink: {
    marginBottom: 12,
  },
  backLinkText: {
    fontSize: 16,
    color: '#2563eb',
    fontWeight: '500',
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: '#111827',
  },
  meta: {
    fontSize: 13,
    color: '#6b7280',
    marginTop: 4,
  },
  description: {
    fontSize: 14,
    color: '#374151',
    lineHeight: 20,
    marginTop: 12,
    backgroundColor: '#f9fafb',
    padding: 12,
    borderRadius: 8,
  },
  joinButton: {
    backgroundColor: '#2563eb',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
    marginLeft: 12,
  },
  joinButtonText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '600',
  },
  section: {
    backgroundColor: '#ffffff',
    marginHorizontal: 16,
    marginTop: 16,
    borderRadius: 12,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 12,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#f3f4f6',
  },
  memberName: {
    fontSize: 14,
    color: '#374151',
    fontWeight: '500',
  },
  adminBadge: {
    backgroundColor: '#f3f4f6',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
  },
  adminBadgeText: {
    fontSize: 11,
    color: '#6b7280',
    fontWeight: '500',
  },
  leaderboard: {
    gap: 0,
  },
  lbHeaderRow: {
    flexDirection: 'row',
    paddingVertical: 8,
    borderBottomWidth: 2,
    borderBottomColor: '#e5e7eb',
  },
  lbHeaderCell: {
    fontSize: 12,
    fontWeight: '600',
    color: '#9ca3af',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  lbRow: {
    flexDirection: 'row',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#f3f4f6',
    alignItems: 'center',
  },
  lbCell: {
    fontSize: 14,
    color: '#374151',
  },
  rankCell: {
    fontWeight: '700',
    color: '#2563eb',
  },
  emptyText: {
    fontSize: 14,
    color: '#9ca3af',
  },
});
