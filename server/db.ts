import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  CustomWordList,
  DailyChallenge,
  DirectMessage,
  MatchHistoryRecord,
  PublicPlayerSummary,
  UserProfile,
} from '../shared/types.ts';
import {
  computeLevelFromXp,
  computeRankTier,
  DEFAULT_EQUIPPED,
  STARTER_UNLOCKED_ITEMS,
} from '../shared/catalog.ts';

interface AbuseReport {
  id: string;
  reporterId: string;
  targetId: string;
  reason: string;
  roomCode?: string;
  createdAt: number;
}

interface StoreShape {
  users: Record<string, UserProfile>;
  passwordHashes: Record<string, string>; // userId -> scrypt hash
  usernameToId: Record<string, string>;
  customWordLists: Record<string, CustomWordList>;
  matchHistory: Record<string, MatchHistoryRecord[]>; // userId -> records
  directMessages: DirectMessage[];
  reports: AbuseReport[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'sarabita-store.json');

function todayDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export function buildFreshDailyChallenges(): DailyChallenge[] {
  return [
    {
      id: 'dc_play_3',
      title: 'العب ثلاث جولات',
      description: 'أكمل 3 جولات في أي وضع لعب اليوم.',
      target: 3,
      progress: 0,
      xpReward: 120,
      coinReward: 90,
      claimed: false,
    },
    {
      id: 'dc_win_2',
      title: 'اربح مرتين',
      description: 'حقق الفوز في جولتين اليوم.',
      target: 2,
      progress: 0,
      xpReward: 160,
      coinReward: 120,
      claimed: false,
    },
    {
      id: 'dc_catch_imposter',
      title: 'اكتشف الإمبوستر',
      description: 'صوّت بنجاح ضد الإمبوستر مرة واحدة اليوم.',
      target: 1,
      progress: 0,
      xpReward: 130,
      coinReward: 100,
      claimed: false,
    },
    {
      id: 'dc_win_imposter',
      title: 'اربح بصفتك إمبوستر',
      description: 'اخدع الجميع وحقق الفوز كإمبوستر اليوم.',
      target: 1,
      progress: 0,
      xpReward: 200,
      coinReward: 150,
      claimed: false,
    },
    {
      id: 'dc_guess_word',
      title: 'خمّن الكلمة',
      description: 'خمّن الكلمة السرية بنجاح بعد انكشافك كإمبوستر.',
      target: 1,
      progress: 0,
      xpReward: 220,
      coinReward: 170,
      claimed: false,
    },
    {
      id: 'dc_play_friends',
      title: 'العب مع أصدقائك',
      description: 'شارك في جولة مع صديق مسجل في قائمتك.',
      target: 1,
      progress: 0,
      xpReward: 140,
      coinReward: 110,
      claimed: false,
    },
  ];
}

function loadStore(): StoreShape {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<StoreShape>;
      return {
        users: parsed.users ?? {},
        passwordHashes: parsed.passwordHashes ?? {},
        usernameToId: parsed.usernameToId ?? {},
        customWordLists: parsed.customWordLists ?? {},
        matchHistory: parsed.matchHistory ?? {},
        directMessages: parsed.directMessages ?? [],
        reports: parsed.reports ?? [],
      };
    }
  } catch (err) {
    console.error('Failed to load store, starting clean:', err);
  }
  return {
    users: {},
    passwordHashes: {},
    usernameToId: {},
    customWordLists: {},
    matchHistory: {},
    directMessages: [],
    reports: [],
  };
}

class PersistentDb {
  private data: StoreShape = loadStore();
  private flushTimer: ReturnType<typeof setTimeout> | null = null;

  public scheduleSave(): void {
    if (this.flushTimer) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      this.saveSync();
    }, 250);
  }

  public saveSync(): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const tmpPath = `${STORE_PATH}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(this.data, null, 2), 'utf8');
      fs.renameSync(tmpPath, STORE_PATH);
    } catch (err) {
      console.error('Failed to persist store:', err);
    }
  }

  public ensureDailyReset(user: UserProfile): UserProfile {
    const today = todayDateKey();
    if (user.stats.dailyLastResetDate !== today) {
      user.stats.dailyLastResetDate = today;
      user.stats.dailyRoundsToday = 0;
      user.stats.dailyWinsToday = 0;
      user.dailyChallenges = buildFreshDailyChallenges();
      this.scheduleSave();
    }
    return user;
  }

  public createUser(params: {
    username: string;
    displayName: string;
    passwordHash?: string;
    isGuest: boolean;
  }): UserProfile {
    const id = `u_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
    const today = todayDateKey();
    const normalizedUsername = params.username.trim().toLowerCase();

    const user: UserProfile = {
      id,
      username: normalizedUsername,
      displayName: params.displayName.trim().slice(0, 24),
      isGuest: params.isGuest,
      xp: 0,
      level: 1,
      coins: 300, // Starter coins so new players can try customizing immediately
      mmr: 1000,
      rankTier: computeRankTier(1000),
      weeklyPoints: 0,
      unlockedItems: [...STARTER_UNLOCKED_ITEMS],
      unlockedAchievements: [],
      equipped: { ...DEFAULT_EQUIPPED },
      stats: {
        gamesPlayed: 0,
        wins: 0,
        imposterGames: 0,
        imposterWins: 0,
        crewWins: 0,
        correctVotes: 0,
        wordsGuessed: 0,
        friendsGames: 0,
        dailyRoundsToday: 0,
        dailyWinsToday: 0,
        dailyLastResetDate: today,
      },
      dailyChallenges: buildFreshDailyChallenges(),
      friends: [],
      friendRequestsIn: [],
      friendRequestsOut: [],
      blockedUsers: [],
      createdAt: Date.now(),
    };

    this.data.users[id] = user;
    if (!params.isGuest) {
      this.data.usernameToId[normalizedUsername] = id;
      if (params.passwordHash) {
        this.data.passwordHashes[id] = params.passwordHash;
      }
    }
    this.data.matchHistory[id] = [];
    this.scheduleSave();
    return user;
  }

  public getUserById(id: string): UserProfile | null {
    const u = this.data.users[id];
    return u ? this.ensureDailyReset(u) : null;
  }

  public getUserByUsername(username: string): UserProfile | null {
    const normalized = username.trim().toLowerCase();
    const id = this.data.usernameToId[normalized];
    if (!id) return null;
    return this.getUserById(id);
  }

  public getPasswordHash(userId: string): string | null {
    return this.data.passwordHashes[userId] ?? null;
  }

  public searchUsers(queryText: string, excludeId: string): UserProfile[] {
    const q = queryText.trim().toLowerCase();
    const all = Object.values(this.data.users).filter((u) => u.id !== excludeId && !u.isGuest);
    if (!q) return all.slice(0, 20);
    return all
      .filter(
        (u) =>
          u.username.toLowerCase().includes(q) ||
          u.displayName.toLowerCase().includes(q),
      )
      .slice(0, 20);
  }

  public getAllUsers(): UserProfile[] {
    return Object.values(this.data.users).map((u) => this.ensureDailyReset(u));
  }

  public toPublicSummary(
    user: UserProfile,
    onlineSet: Set<string>,
    roomLookup: Map<string, string>,
  ): PublicPlayerSummary {
    return {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      level: user.level,
      mmr: user.mmr,
      rankTier: user.rankTier,
      weeklyPoints: user.weeklyPoints,
      equipped: user.equipped,
      online: onlineSet.has(user.id),
      currentRoomCode: roomLookup.get(user.id) ?? null,
    };
  }

  public addXpAndCoins(userId: string, xpDelta: number, coinsDelta: number, mmrDelta: number): void {
    const user = this.getUserById(userId);
    if (!user) return;
    user.xp = Math.max(0, user.xp + xpDelta);
    user.level = computeLevelFromXp(user.xp);
    user.coins = Math.max(0, user.coins + coinsDelta);
    user.mmr = Math.max(500, user.mmr + mmrDelta);
    user.rankTier = computeRankTier(user.mmr);
    if (xpDelta > 0) {
      user.weeklyPoints += xpDelta;
    }
    this.scheduleSave();
  }

  public addMatchRecord(userId: string, record: MatchHistoryRecord): void {
    if (!this.data.matchHistory[userId]) {
      this.data.matchHistory[userId] = [];
    }
    this.data.matchHistory[userId].unshift(record);
    this.data.matchHistory[userId] = this.data.matchHistory[userId].slice(0, 50);
    this.scheduleSave();
  }

  public getMatchHistory(userId: string): MatchHistoryRecord[] {
    return this.data.matchHistory[userId] ?? [];
  }

  public getCustomWordListsForUser(userId: string): CustomWordList[] {
    return Object.values(this.data.customWordLists).filter((l) => l.ownerId === userId);
  }

  public getCustomWordListById(listId: string): CustomWordList | null {
    return this.data.customWordLists[listId] ?? null;
  }

  public saveCustomWordList(list: CustomWordList): void {
    this.data.customWordLists[list.id] = list;
    this.scheduleSave();
  }

  public deleteCustomWordList(listId: string, ownerId: string): boolean {
    const existing = this.data.customWordLists[listId];
    if (!existing || existing.ownerId !== ownerId) return false;
    delete this.data.customWordLists[listId];
    this.scheduleSave();
    return true;
  }

  public addDirectMessage(msg: DirectMessage): void {
    this.data.directMessages.push(msg);
    if (this.data.directMessages.length > 2000) {
      this.data.directMessages = this.data.directMessages.slice(-2000);
    }
    this.scheduleSave();
  }

  public getDirectMessagesBetween(userA: string, userB: string): DirectMessage[] {
    return this.data.directMessages
      .filter(
        (m) =>
          (m.fromId === userA && m.toId === userB) ||
          (m.fromId === userB && m.toId === userA),
      )
      .slice(-80);
  }

  public addReport(report: AbuseReport): void {
    this.data.reports.push(report);
    this.scheduleSave();
  }
}

export const db = new PersistentDb();
