import type {
  CustomWordList,
  DirectMessage,
  EquippedCosmetics,
  MatchHistoryRecord,
  PublicPlayerSummary,
  RoomPublicState,
  RoomSettings,
  UserProfile,
  WordEntry,
} from '../../shared/types.ts';

// Keep auth token strictly in JS memory per security best practices
let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers ?? {});
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }
  const res = await fetch(path, { ...init, headers });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || `خطأ في الخادم (${res.status})`);
  }
  return data;
}

export const api = {
  register(username: string, displayName: string, password: string) {
    return apiFetch<{ token: string; user: UserProfile }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username, displayName, password }),
    });
  },
  login(username: string, password: string) {
    return apiFetch<{ token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
  },
  guest(displayName: string) {
    return apiFetch<{ token: string; user: UserProfile }>('/api/auth/guest', {
      method: 'POST',
      body: JSON.stringify({ displayName }),
    });
  },
  me() {
    return apiFetch<{ user: UserProfile; currentRoomCode: string | null }>('/api/auth/me');
  },
  updateProfile(payload: { displayName?: string; equipped?: Partial<EquippedCosmetics> }) {
    return apiFetch<{ user: UserProfile }>('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
  buyShopItem(itemId: string) {
    return apiFetch<{ user: UserProfile; message: string }>('/api/shop/buy', {
      method: 'POST',
      body: JSON.stringify({ itemId }),
    });
  },
  claimChallenge(challengeId: string) {
    return apiFetch<{ user: UserProfile }>('/api/challenges/claim', {
      method: 'POST',
      body: JSON.stringify({ challengeId }),
    });
  },
  getRanking() {
    return apiFetch<{
      leaderboard: Array<PublicPlayerSummary & { rank: number; wins: number; gamesPlayed: number }>;
      weekly: Array<PublicPlayerSummary & { rank: number; wins: number; gamesPlayed: number }>;
    }>('/api/ranking');
  },
  getHistory() {
    return apiFetch<{
      history: MatchHistoryRecord[];
    }>('/api/history');
  },
  getFriends() {
    return apiFetch<{
      friends: PublicPlayerSummary[];
      requestsIn: PublicPlayerSummary[];
      requestsOut: PublicPlayerSummary[];
      blockedUsers: string[];
    }>('/api/friends');
  },
  searchUsers(q: string) {
    return apiFetch<{ users: PublicPlayerSummary[] }>(
      `/api/users/search?q=${encodeURIComponent(q)}`,
    );
  },
  sendFriendRequest(targetId: string) {
    return apiFetch<{ message: string }>('/api/friends/request', {
      method: 'POST',
      body: JSON.stringify({ targetId }),
    });
  },
  respondFriendRequest(targetId: string, accept: boolean) {
    return apiFetch<{ message: string }>('/api/friends/respond', {
      method: 'POST',
      body: JSON.stringify({ targetId, accept }),
    });
  },
  blockUser(targetId: string, unblock = false) {
    return apiFetch<{ blockedUsers: string[] }>('/api/friends/block', {
      method: 'POST',
      body: JSON.stringify({ targetId, unblock }),
    });
  },
  inviteFriend(friendId: string, roomCode: string) {
    return apiFetch<{ message: string }>('/api/friends/invite', {
      method: 'POST',
      body: JSON.stringify({ friendId, roomCode }),
    });
  },
  getDirectMessages(friendId: string) {
    return apiFetch<{ messages: DirectMessage[] }>(
      `/api/friends/messages/${encodeURIComponent(friendId)}`,
    );
  },
  sendDirectMessage(toId: string, text: string) {
    return apiFetch<{ message: DirectMessage }>('/api/friends/messages', {
      method: 'POST',
      body: JSON.stringify({ toId, text }),
    });
  },
  reportPlayer(targetId: string, reason: string, roomCode?: string) {
    return apiFetch<{ message: string }>('/api/report', {
      method: 'POST',
      body: JSON.stringify({ targetId, reason, roomCode }),
    });
  },
  getWords() {
    return apiFetch<{
      categories: string[];
      builtinCount: number;
      builtinWords: WordEntry[];
      customLists: CustomWordList[];
    }>('/api/words');
  },
  saveCustomList(payload: { id?: string; name: string; words: Partial<WordEntry>[] }) {
    return apiFetch<{ list: CustomWordList }>('/api/words/lists', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  deleteCustomList(listId: string) {
    return apiFetch<{ ok: boolean }>(`/api/words/lists/${encodeURIComponent(listId)}`, {
      method: 'DELETE',
    });
  },
  listPublicRooms() {
    return apiFetch<{
      rooms: Array<{
        code: string;
        hostName: string;
        playersCount: number;
        maxPlayers: number;
        mode: string;
        isRanked: boolean;
        phase: string;
      }>;
    }>('/api/rooms/public');
  },
  createRoom(settings?: Partial<RoomSettings>) {
    return apiFetch<{ code: string; state: RoomPublicState }>('/api/rooms/create', {
      method: 'POST',
      body: JSON.stringify({ settings }),
    });
  },
  playNow(ranked: boolean) {
    return apiFetch<{ code: string; state: RoomPublicState }>('/api/rooms/play-now', {
      method: 'POST',
      body: JSON.stringify({ ranked }),
    });
  },
  joinRoom(code: string) {
    return apiFetch<{ code: string; state: RoomPublicState }>('/api/rooms/join', {
      method: 'POST',
      body: JSON.stringify({ code }),
    });
  },
  getRtcConfig() {
    return apiFetch<{
      iceServers: RTCIceServer[];
      livekitConfigured: boolean;
      agoraConfigured: boolean;
    }>('/api/rtc/config');
  },
};
