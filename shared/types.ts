export type GameMode = 'CLASSIC' | 'DOUBLE_IMPOSTER' | 'SIMILAR_WORDS';

export type GamePhase =
  | 'LOBBY'
  | 'DEALING'
  | 'READING'
  | 'DISCUSSION'
  | 'VOTING'
  | 'REVEAL'
  | 'WORD_GUESS'
  | 'ROUND_END';

export type VoiceMode = 'FREE_TALK' | 'TURN_TALK' | 'DISCUSSION' | 'SECRET_MEETING';

export type SpecialRole =
  | 'CREWMATE'
  | 'IMPOSTER'
  | 'MASTER_IMPOSTER'
  | 'DETECTIVE'
  | 'DOCTOR'
  | 'GUARD'
  | 'TRICKSTER';

export type DifficultyLevel = 'EASY' | 'MEDIUM' | 'HARD' | 'EXPERT';

export type RandomEventId =
  | 'SILENCE'
  | 'RAPID_FIRE'
  | 'INVESTIGATION'
  | 'TIME_CRUNCH'
  | 'SUSPICION'
  | 'SHUFFLE_ORDER'
  | 'FORCED_QUESTION'
  | 'SUDDEN_CHALLENGE';

export interface RandomEventInfo {
  id: RandomEventId;
  title: string;
  description: string;
  durationSeconds?: number;
}

export interface WordEntry {
  id: string;
  word: string;
  similarWord?: string;
  category: string;
  difficulty: DifficultyLevel;
  hint?: string;
  isCustom?: boolean;
}

export interface CustomWordList {
  id: string;
  ownerId: string;
  name: string;
  words: WordEntry[];
  createdAt: number;
}

export interface EquippedCosmetics {
  avatarId: string;
  frameId: string;
  nameColorId: string;
  cardSkinId: string;
  winEffectId: string;
  entranceEffectId: string;
  titleId: string;
}

export interface PlayerStats {
  gamesPlayed: number;
  wins: number;
  imposterGames: number;
  imposterWins: number;
  crewWins: number;
  correctVotes: number;
  wordsGuessed: number;
  friendsGames: number;
  dailyRoundsToday: number;
  dailyWinsToday: number;
  dailyLastResetDate: string;
}

export interface DailyChallenge {
  id: string;
  title: string;
  description: string;
  target: number;
  progress: number;
  xpReward: number;
  coinReward: number;
  claimed: boolean;
}

export interface MatchHistoryRecord {
  id: string;
  roomCode: string;
  mode: GameMode;
  isRanked: boolean;
  won: boolean;
  role: SpecialRole;
  secretWord: string;
  winnerSide: 'CREW' | 'IMPOSTER';
  xpEarned: number;
  coinsEarned: number;
  mmrDelta: number;
  playersCount: number;
  playedAt: number;
}

export interface UserProfile {
  id: string;
  username: string;
  displayName: string;
  isGuest: boolean;
  xp: number;
  level: number;
  coins: number;
  mmr: number;
  rankTier: string;
  weeklyPoints: number;
  unlockedItems: string[];
  unlockedAchievements: string[];
  equipped: EquippedCosmetics;
  stats: PlayerStats;
  dailyChallenges: DailyChallenge[];
  friends: string[];
  friendRequestsIn: string[];
  friendRequestsOut: string[];
  blockedUsers: string[];
  createdAt: number;
}

export interface PublicPlayerSummary {
  id: string;
  username: string;
  displayName: string;
  level: number;
  mmr: number;
  rankTier: string;
  weeklyPoints: number;
  equipped: EquippedCosmetics;
  online: boolean;
  currentRoomCode?: string | null;
}

export interface RoomSettings {
  mode: GameMode;
  imposterCount: number;
  maxPlayers: number;
  isRanked: boolean;
  isPrivate: boolean;
  singlePhoneMode: boolean;
  enableSpecialRoles: boolean;
  enableRandomEvents: boolean;
  enabledEvents: RandomEventId[];
  allowCamera: boolean;
  voiceMode: VoiceMode;
  discussionSeconds: number;
  votingSeconds: number;
  category: string;
  difficulty: DifficultyLevel | 'ALL';
  customListId?: string | null;
}

export interface RoomPlayerPublic {
  id: string;
  displayName: string;
  isHost: boolean;
  connected: boolean;
  isSpectator: boolean;
  eliminated: boolean;
  hasViewedCard: boolean;
  hasVoted: boolean;
  micEnabled: boolean;
  camEnabled: boolean;
  isSpeaking: boolean;
  equipped: EquippedCosmetics;
  level: number;
  rankTier: string;
  roleRevealed?: SpecialRole;
}

export interface SecretPlayerView {
  playerId: string;
  role: SpecialRole;
  isImposter: boolean;
  secretWord: string | null;
  categoryLabel: string;
  hintText: string | null;
  fellowImposters: { id: string; displayName: string }[];
  abilityUsed: boolean;
  abilityResult: string | null;
  protectedByDoctor: boolean;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  channel: 'ROOM' | 'IMPOSTER_SECRET' | 'SPECTATOR';
  emoji?: string;
  createdAt: number;
}

export interface DirectMessage {
  id: string;
  fromId: string;
  fromName: string;
  toId: string;
  text: string;
  createdAt: number;
}

export interface VoteResultSummary {
  tallies: Record<string, number>;
  eliminatedId: string | null;
  isTie: boolean;
  isRunoff: boolean;
  runoffCandidates: string[];
}

export interface RoundSummary {
  winnerSide: 'CREW' | 'IMPOSTER';
  reason: string;
  secretWord: string;
  imposterIds: string[];
  imposterGuess: string | null;
  imposterGuessedCorrectly: boolean;
  rewardsByPlayer: Record<
    string,
    {
      xp: number;
      coins: number;
      mmrDelta: number;
      newlyUnlockedAchievements: string[];
    }
  >;
}

export interface RoomPublicState {
  code: string;
  hostId: string;
  roundNumber: number;
  phase: GamePhase;
  phaseEndsAt: number | null;
  settings: RoomSettings;
  players: RoomPlayerPublic[];
  turnOrder: string[];
  activeSpeakerIndex: number;
  singlePhoneCursorIndex: number;
  activeEvent: RandomEventInfo | null;
  forcedQuestionPair: { askerId: string; targetId: string } | null;
  eventBonusPoints: number;
  isRunoff: boolean;
  runoffCandidates: string[];
  voteSummary: VoteResultSummary | null;
  roundSummary: RoundSummary | null;
  roomChat: ChatMessage[];
  secretImposterChat: ChatMessage[];
  spectatorChat: ChatMessage[];
  selfSecret: SecretPlayerView | null;
}

export interface ShopItem {
  id: string;
  category: keyof EquippedCosmetics;
  name: string;
  description: string;
  price: number;
  previewValue: string;
}

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  rewardCoins: number;
  rewardXp: number;
}

export interface GameNotification {
  id: string;
  type: 'INVITE' | 'PLAYER_JOIN' | 'PHASE' | 'ACHIEVEMENT' | 'CHALLENGE' | 'SYSTEM';
  title: string;
  message: string;
  roomCode?: string;
  createdAt: number;
}
