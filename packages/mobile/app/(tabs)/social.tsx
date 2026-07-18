import { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  TextInput,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { api } from '../../src/api/client';

interface Club {
  id: string;
  name: string;
  description: string | null;
  isPublic: boolean;
  memberCount: number;
}

interface FriendItem {
  id: string;
  friend: {
    id: string;
    name: string;
    email: string;
  };
  since: string;
}

interface PendingRequest {
  id: string;
  requester: {
    id: string;
    name: string;
    email: string;
  };
  createdAt: string;
}

export default function SocialScreen() {
  const router = useRouter();
  const [clubs, setClubs] = useState<Club[]>([]);
  const [friends, setFriends] = useState<FriendItem[]>([]);
  const [pendingRequests, setPendingRequests] = useState<PendingRequest[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefetching, setIsRefetching] = useState(false);
  const [showCreateClub, setShowCreateClub] = useState(false);
  const [clubName, setClubName] = useState('');
  const [clubDesc, setClubDesc] = useState('');
  const [clubIsPublic, setClubIsPublic] = useState(true);
  const [friendIdInput, setFriendIdInput] = useState('');

  const loadData = useCallback(async (quiet = false) => {
    if (!quiet) setIsLoading(true);
    try {
      const [clubsRes, friendsRes, pendingRes] = await Promise.all([
        api.get<Club[]>('/clubs'),
        api.get<FriendItem[]>('/friends'),
        api.get<PendingRequest[]>('/friends/pending'),
      ]);
      setClubs(clubsRes.data);
      setFriends(friendsRes.data);
      setPendingRequests(pendingRes.data);
    } catch {
      // Silent fail
    } finally {
      setIsLoading(false);
      setIsRefetching(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRefresh = useCallback(async () => {
    setIsRefetching(true);
    await loadData(true);
  }, [loadData]);

  const handleCreateClub = useCallback(async () => {
    if (!clubName.trim()) return;
    try {
      await api.post('/clubs', {
        name: clubName.trim(),
        description: clubDesc.trim() || undefined,
        isPublic: clubIsPublic,
      });
      setShowCreateClub(false);
      setClubName('');
      setClubDesc('');
      setClubIsPublic(true);
      loadData(true);
    } catch (err: unknown) {
      const msg = err && typeof err === 'object' && 'message' in err
        ? (err as { message: string }).message
        : 'Failed to create club';
      Alert.alert('Error', msg);
    }
  }, [clubName, clubDesc, clubIsPublic, loadData]);

  const handleAcceptRequest = useCallback(async (id: string) => {
    try {
      await api.put(`/friends/${id}/accept`, {});
      loadData(true);
    } catch {
      Alert.alert('Error', 'Failed to accept request');
    }
  }, [loadData]);

  const handleRejectRequest = useCallback(async (id: string) => {
    try {
      await api.put(`/friends/${id}/reject`, {});
      loadData(true);
    } catch {
      Alert.alert('Error', 'Failed to reject request');
    }
  }, [loadData]);

  const handleSendFriendRequest = useCallback(async () => {
    if (!friendIdInput.trim()) return;
    try {
      await api.post('/friends/request', { addresseeId: friendIdInput.trim() });
      setFriendIdInput('');
      Alert.alert('Success', 'Friend request sent!');
    } catch (err: unknown) {
      const msg = err && typeof err === 'object' && 'message' in err
        ? (err as { message: string }).message
        : 'Failed to send request';
      Alert.alert('Error', msg);
    }
  }, [friendIdInput]);

  if (isLoading) {
    return (
      <View style={styles.centerState}>
        <ActivityIndicator size="large" color="#2563eb" />
        <Text style={styles.stateText}>Loading social...</Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      refreshControl={
        <RefreshControl refreshing={isRefetching} onRefresh={handleRefresh} />
      }
    >
      {/* Pending Friend Requests */}
      {pendingRequests.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            Pending Requests ({pendingRequests.length})
          </Text>
          {pendingRequests.map((req) => (
            <View key={req.id} style={styles.row}>
              <View style={styles.rowInfo}>
                <Text style={styles.rowName}>{req.requester.name}</Text>
                <Text style={styles.rowEmail}>{req.requester.email}</Text>
              </View>
              <View style={styles.rowActions}>
                <TouchableOpacity
                  style={styles.acceptButton}
                  onPress={() => handleAcceptRequest(req.id)}
                >
                  <Text style={styles.acceptButtonText}>Accept</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.rejectButton}
                  onPress={() => handleRejectRequest(req.id)}
                >
                  <Text style={styles.rejectButtonText}>Reject</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </View>
      )}

      {/* Clubs Section */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Clubs</Text>
          <TouchableOpacity
            onPress={() => setShowCreateClub(!showCreateClub)}
          >
            <Text style={styles.actionLink}>
              {showCreateClub ? 'Cancel' : 'Create'}
            </Text>
          </TouchableOpacity>
        </View>

        {showCreateClub && (
          <View style={styles.formCard}>
            <TextInput
              style={styles.input}
              placeholder="Club name"
              placeholderTextColor="#9ca3af"
              value={clubName}
              onChangeText={setClubName}
            />
            <TextInput
              style={[styles.input, styles.textArea]}
              placeholder="Description (optional)"
              placeholderTextColor="#9ca3af"
              value={clubDesc}
              onChangeText={setClubDesc}
              multiline
            />
            <TouchableOpacity
              style={styles.checkboxRow}
              onPress={() => setClubIsPublic(!clubIsPublic)}
            >
              <View
                style={[
                  styles.checkbox,
                  clubIsPublic && styles.checkboxChecked,
                ]}
              >
                {clubIsPublic && <Text style={styles.checkmark}>✓</Text>}
              </View>
              <Text style={styles.checkboxLabel}>Public club</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.submitButton,
                !clubName.trim() && styles.buttonDisabled,
              ]}
              onPress={handleCreateClub}
              disabled={!clubName.trim()}
            >
              <Text style={styles.submitButtonText}>Create Club</Text>
            </TouchableOpacity>
          </View>
        )}

        {clubs.length === 0 ? (
          <Text style={styles.emptyText}>No clubs yet. Create one!</Text>
        ) : (
          clubs.map((club) => (
            <TouchableOpacity
              key={club.id}
              style={styles.row}
              onPress={() => router.push(`/club-detail?id=${club.id}`)}
            >
              <View style={styles.rowInfo}>
                <Text style={styles.rowName}>{club.name}</Text>
                <Text style={styles.rowMeta}>
                  {club.memberCount} member{club.memberCount !== 1 ? 's' : ''} · {club.isPublic ? 'Public' : 'Private'}
                </Text>
              </View>
              <Text style={styles.chevron}>›</Text>
            </TouchableOpacity>
          ))
        )}
      </View>

      {/* Friends Section */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>
            Friends ({friends.length})
          </Text>
        </View>

        <View style={styles.formCard}>
          <View style={styles.addFriendRow}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              placeholder="Enter user ID"
              placeholderTextColor="#9ca3af"
              value={friendIdInput}
              onChangeText={setFriendIdInput}
            />
            <TouchableOpacity
              style={[
                styles.sendButton,
                !friendIdInput.trim() && styles.buttonDisabled,
              ]}
              onPress={handleSendFriendRequest}
              disabled={!friendIdInput.trim()}
            >
              <Text style={styles.sendButtonText}>Add</Text>
            </TouchableOpacity>
          </View>
        </View>

        {friends.length === 0 ? (
          <Text style={styles.emptyText}>
            No friends yet. Send a friend request!
          </Text>
        ) : (
          friends.map((f) => (
            <View key={f.id} style={styles.row}>
              <View style={styles.rowInfo}>
                <Text style={styles.rowName}>{f.friend.name}</Text>
                <Text style={styles.rowEmail}>{f.friend.email}</Text>
              </View>
              <TouchableOpacity
                style={styles.messageButton}
                onPress={() => router.push(`/message-thread?userId=${f.friend.id}`)}
              >
                <Text style={styles.messageButtonText}>Message</Text>
              </TouchableOpacity>
            </View>
          ))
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
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f9fafb',
  },
  stateText: {
    fontSize: 14,
    color: '#6b7280',
    marginTop: 12,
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
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 8,
  },
  actionLink: {
    fontSize: 14,
    color: '#2563eb',
    fontWeight: '600',
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#f3f4f6',
  },
  rowInfo: {
    flex: 1,
  },
  rowName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#111827',
  },
  rowEmail: {
    fontSize: 12,
    color: '#9ca3af',
    marginTop: 1,
  },
  rowMeta: {
    fontSize: 12,
    color: '#9ca3af',
    marginTop: 1,
  },
  rowActions: {
    flexDirection: 'row',
    gap: 6,
  },
  acceptButton: {
    backgroundColor: '#2563eb',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  acceptButtonText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '600',
  },
  rejectButton: {
    borderWidth: 1,
    borderColor: '#d1d5db',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  rejectButtonText: {
    color: '#6b7280',
    fontSize: 12,
    fontWeight: '500',
  },
  chevron: {
    fontSize: 20,
    color: '#9ca3af',
    marginLeft: 8,
  },
  formCard: {
    marginBottom: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#111827',
    backgroundColor: '#f9fafb',
    marginBottom: 8,
  },
  textArea: {
    minHeight: 60,
    textAlignVertical: 'top',
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: '#d1d5db',
    justifyContent: 'center',
    alignItems: 'center',
  },
  checkboxChecked: {
    backgroundColor: '#2563eb',
    borderColor: '#2563eb',
  },
  checkmark: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
  checkboxLabel: {
    fontSize: 14,
    color: '#374151',
  },
  submitButton: {
    backgroundColor: '#2563eb',
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  submitButtonText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '600',
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  addFriendRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  sendButton: {
    backgroundColor: '#2563eb',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
  },
  sendButtonText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '600',
  },
  messageButton: {
    borderWidth: 1,
    borderColor: '#2563eb',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  messageButtonText: {
    color: '#2563eb',
    fontSize: 12,
    fontWeight: '600',
  },
  emptyText: {
    fontSize: 14,
    color: '#9ca3af',
    paddingVertical: 8,
  },
});
