import { useState, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  ActivityIndicator,
  TouchableOpacity,
  RefreshControl,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { api } from '../../src/api/client';

interface WorkoutInfo {
  id: string;
  date: string;
  distanceKm: string | null;
  durationMinutes: number | null;
  perceivedEffort: number | null;
  notes: string | null;
}

interface UserInfo {
  id: string;
  name: string;
  email: string;
}

interface FeedEntry {
  id: string;
  userId: string;
  privacy: string;
  createdAt: string;
  workoutLogId: string | null;
  workout: WorkoutInfo | null;
  user: UserInfo;
}

interface Comment {
  id: string;
  workoutLogId: string;
  userId: string;
  body: string;
  createdAt: string;
  user: UserInfo;
}

function formatTimeAgo(dateStr: string): string {
  const now = Date.now();
  const date = new Date(dateStr).getTime();
  const diffMinutes = Math.floor((now - date) / 60000);
  if (diffMinutes < 1) return 'just now';
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(dateStr).toLocaleDateString();
}

function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}min`;
  return `${h}h ${m}min`;
}

export default function FeedScreen() {
  const router = useRouter();
  const [entries, setEntries] = useState<FeedEntry[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefetching, setIsRefetching] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [comments, setComments] = useState<Record<string, Comment[]>>({});
  const [commentInputs, setCommentInputs] = useState<Record<string, string>>({});
  const [expandedComments, setExpandedComments] = useState<Record<string, boolean>>({});

  const fetchFeed = useCallback(async (cursor?: string) => {
    try {
      const path = cursor ? `/feed?cursor=${encodeURIComponent(cursor)}` : '/feed';
      const response = await api.get<FeedEntry[]>(path);
      if (cursor) {
        setEntries((prev) => [...prev, ...response.data]);
      } else {
        setEntries(response.data);
      }
      setNextCursor((response.meta?.nextCursor as string) ?? null);
    } catch (err: unknown) {
      const msg = err && typeof err === 'object' && 'message' in err
        ? (err as { message: string }).message
        : 'Failed to load feed';
      setError(msg);
    }
  }, []);

  const loadData = useCallback(async (quiet = false) => {
    if (!quiet) setIsLoading(true);
    setError(null);
    await fetchFeed();
    if (!quiet) setIsLoading(false);
  }, [fetchFeed]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRefresh = useCallback(async () => {
    setIsRefetching(true);
    setEntries([]);
    setNextCursor(null);
    await fetchFeed();
    setIsRefetching(false);
  }, [fetchFeed]);

  const handleLoadMore = useCallback(async () => {
    if (!nextCursor || isLoadingMore) return;
    setIsLoadingMore(true);
    await fetchFeed(nextCursor);
    setIsLoadingMore(false);
  }, [nextCursor, isLoadingMore, fetchFeed]);

  const fetchComments = useCallback(async (workoutLogId: string) => {
    try {
      const response = await api.get<Comment[]>(`/workouts/${workoutLogId}/comments`);
      setComments((prev) => ({ ...prev, [workoutLogId]: response.data }));
    } catch {
      // Silent fail
    }
  }, []);

  const toggleComments = useCallback((workoutLogId: string) => {
    const isExpanded = expandedComments[workoutLogId];
    if (!isExpanded && !comments[workoutLogId]) {
      fetchComments(workoutLogId);
    }
    setExpandedComments((prev) => ({ ...prev, [workoutLogId]: !isExpanded }));
  }, [expandedComments, comments, fetchComments]);

  const handlePostComment = useCallback(async (workoutLogId: string) => {
    const body = commentInputs[workoutLogId]?.trim();
    if (!body) return;
    try {
      await api.post(`/workouts/${workoutLogId}/comments`, { body });
      setCommentInputs((prev) => ({ ...prev, [workoutLogId]: '' }));
      fetchComments(workoutLogId);
    } catch {
      // Silent fail
    }
  }, [commentInputs, fetchComments]);

  const renderEntry = useCallback(({ item: entry }: { item: FeedEntry }) => (
    <View style={styles.entry}>
      <View style={styles.entryHeader}>
        <Text style={styles.userName}>{entry.user?.name ?? 'Unknown'}</Text>
        <View style={styles.entryMeta}>
          <Text style={styles.privacyBadge}>{entry.privacy}</Text>
          <Text style={styles.timeAgo}>{formatTimeAgo(entry.createdAt)}</Text>
        </View>
      </View>

      {entry.workout && (
        <View style={styles.workoutCard}>
          <View style={styles.statRow}>
            <Text style={styles.stat}>
              <Text style={styles.statLabel}>Distance: </Text>
              {Number(entry.workout.distanceKm).toFixed(2)} km
            </Text>
            <Text style={styles.stat}>
              <Text style={styles.statLabel}>Duration: </Text>
              {entry.workout.durationMinutes != null ? formatDuration(entry.workout.durationMinutes) : '-'}
            </Text>
            {entry.workout.perceivedEffort && (
              <Text style={styles.stat}>
                <Text style={styles.statLabel}>Effort: </Text>
                {entry.workout.perceivedEffort}/10
              </Text>
            )}
          </View>
          {entry.workout.notes && (
            <Text style={styles.notes}>"{entry.workout.notes}"</Text>
          )}
        </View>
      )}

      {entry.workoutLogId && (
        <View style={styles.commentSection}>
          <TouchableOpacity onPress={() => toggleComments(entry.workoutLogId!)}>
            <Text style={styles.commentToggle}>
              {expandedComments[entry.workoutLogId]
                ? 'Hide comments'
                : `Comments (${comments[entry.workoutLogId]?.length ?? 0})`}
            </Text>
          </TouchableOpacity>

          {expandedComments[entry.workoutLogId] && (
            <>
              {comments[entry.workoutLogId]?.map((c) => (
                <View key={c.id} style={styles.commentItem}>
                  <Text style={styles.commentAuthor}>{c.user.name}:</Text>
                  <Text style={styles.commentBody}>{c.body}</Text>
                </View>
              ))}
              <View style={styles.commentForm}>
                <TextInput
                  style={styles.commentInput}
                  placeholder="Write a comment..."
                  placeholderTextColor="#9ca3af"
                  value={commentInputs[entry.workoutLogId] ?? ''}
                  onChangeText={(text) =>
                    setCommentInputs((prev) => ({
                      ...prev,
                      [entry.workoutLogId!]: text,
                    }))
                  }
                />
                <TouchableOpacity
                  style={[
                    styles.postButton,
                    !(commentInputs[entry.workoutLogId]?.trim()) && styles.postButtonDisabled,
                  ]}
                  onPress={() => handlePostComment(entry.workoutLogId!)}
                  disabled={!(commentInputs[entry.workoutLogId]?.trim())}
                >
                  <Text style={styles.postButtonText}>Post</Text>
                </TouchableOpacity>
              </View>
            </>
          )}
        </View>
      )}
    </View>
  ), [comments, expandedComments, commentInputs, toggleComments, handlePostComment]);

  if (isLoading) {
    return (
      <View style={styles.centerState}>
        <ActivityIndicator size="large" color="#2563eb" />
        <Text style={styles.stateText}>Loading feed...</Text>
      </View>
    );
  }

  if (error && entries.length === 0) {
    return (
      <View style={styles.centerState}>
        <Text style={styles.errorText}>Failed to load feed.</Text>
        <TouchableOpacity style={styles.retryButton} onPress={handleRefresh}>
          <Text style={styles.retryText}>Retry</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={90}
    >
      <FlatList
        data={entries}
        keyExtractor={(item) => item.id}
        renderItem={renderEntry}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl refreshing={isRefetching} onRefresh={handleRefresh} />
        }
        onEndReached={handleLoadMore}
        onEndReachedThreshold={0.5}
        ListFooterComponent={
          isLoadingMore ? (
            <ActivityIndicator size="small" color="#2563eb" style={{ padding: 16 }} />
          ) : nextCursor ? (
            <TouchableOpacity style={styles.loadMore} onPress={handleLoadMore}>
              <Text style={styles.loadMoreText}>Load more</Text>
            </TouchableOpacity>
          ) : null
        }
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>No activity yet</Text>
            <Text style={styles.emptySubtitle}>
              Follow friends or join clubs to see their workouts!
            </Text>
          </View>
        }
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f9fafb',
  },
  listContent: {
    padding: 16,
  },
  centerState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    backgroundColor: '#f9fafb',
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
  entry: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
  },
  entryHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  userName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#111827',
  },
  entryMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  privacyBadge: {
    fontSize: 11,
    color: '#6b7280',
    backgroundColor: '#f3f4f6',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
    overflow: 'hidden',
  },
  timeAgo: {
    fontSize: 12,
    color: '#9ca3af',
  },
  workoutCard: {
    backgroundColor: '#f9fafb',
    borderRadius: 8,
    padding: 12,
    marginBottom: 8,
  },
  statRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  stat: {
    fontSize: 13,
    color: '#374151',
  },
  statLabel: {
    color: '#9ca3af',
  },
  notes: {
    fontSize: 13,
    color: '#6b7280',
    fontStyle: 'italic',
    marginTop: 6,
    lineHeight: 18,
  },
  commentSection: {
    borderTopWidth: 1,
    borderTopColor: '#f3f4f6',
    paddingTop: 10,
  },
  commentToggle: {
    fontSize: 13,
    color: '#2563eb',
    fontWeight: '500',
  },
  commentItem: {
    flexDirection: 'row',
    gap: 6,
    paddingVertical: 4,
  },
  commentAuthor: {
    fontWeight: '600',
    color: '#111827',
    fontSize: 13,
  },
  commentBody: {
    color: '#374151',
    fontSize: 13,
    flex: 1,
    lineHeight: 18,
  },
  commentForm: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
    alignItems: 'center',
  },
  commentInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
    color: '#111827',
    backgroundColor: '#f9fafb',
  },
  postButton: {
    backgroundColor: '#2563eb',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  postButtonDisabled: {
    opacity: 0.5,
  },
  postButtonText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '600',
  },
  loadMore: {
    padding: 16,
    alignItems: 'center',
  },
  loadMoreText: {
    color: '#2563eb',
    fontSize: 14,
    fontWeight: '500',
  },
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 80,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#111827',
    marginBottom: 4,
  },
  emptySubtitle: {
    fontSize: 14,
    color: '#6b7280',
    textAlign: 'center',
  },
});
