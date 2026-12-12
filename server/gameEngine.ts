import crypto from 'node:crypto';
import type {
  ChatMessage,
  DifficultyLevel,
  GameMode,
  GamePhase,
  RandomEventId,
  RandomEventInfo,
  RoomPlayerPublic,
  RoomPublicState,
  RoomSettings,
  RoundSummary,
  SecretPlayerView,
  SpecialRole,
  VoiceMode,
  VoteResultSummary,
  WordEntry,
} from '../shared/types.ts';
import { BUILTIN_WORDS, RANDOM_EVENTS_CATALOG } from '../shared/wordBank.ts';
import { ACHIEVEMENTS_CATALOG, DEFAULT_EQUIPPED } from '../shared/catalog.ts';
import { db } from './db.ts';

interface InternalPlayer {
  id: string;
  displayName: string;
  isLocalSeat: boolean;
  isHost: boolean;
  connected: boolean;
  isSpectator: boolean;
  eliminated: boolean;
  hasViewedCard: boolean;
  hasConfirmedCard: boolean;
  hasVoted: boolean;
  micEnabled: boolean;
  camEnabled: boolean;
  isSpeaking: boolean;
  role: SpecialRole;
  assignedWord: string | null;
  abilityUsed: boolean;
  abilityResult: string | null;
  protectedByDoctor: boolean;
  shieldedByGuard: boolean;
  scrambledByMaster: boolean;
}

interface InternalRoom {
  code: string;
  hostId: string;
  roundNumber: number;
  phase: GamePhase;
  phaseEndsAt: number | null;
  settings: RoomSettings;
  players: InternalPlayer[];
  turnOrder: string[];
  activeSpeakerIndex: number;
  singlePhoneCursorIndex: number;
  singlePhoneCardRevealed: boolean;
  secretWordEntry: WordEntry | null;
  imposterIds: string[];
  votes: Record<string, string>; // voterId -> targetId
  runoffCandidates: string[];
  isRunoff: boolean;
  activeEvent: RandomEventInfo | null;
  forcedQuestionPair: { askerId: string; targetId: string } | null;
  eventBonusPoints: number;
  voteSummary: VoteResultSummary | null;
  roundSummary: RoundSummary | null;
  roomChat: ChatMessage[];
  secretImposterChat: ChatMessage[];
  spectatorChat: ChatMessage[];
  timer: ReturnType<typeof setTimeout> | null;
  turnTimer: ReturnType<typeof setTimeout> | null;
  createdAt: number;
}

export type BroadcastHook = (roomCode: string) => void;
export type NotifyHook = (
  userIds: string[],
  payload: {
    type: 'INVITE' | 'PLAYER_JOIN' | 'PHASE' | 'ACHIEVEMENT' | 'CHALLENGE' | 'SYSTEM';
    title: string;
    message: string;
    roomCode?: string;
  },
) => void;

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function normalizeArabicWord(input: string): string {
  const stripped = input
    .trim()
    .replace(/[\u064B-\u065F\u0670]/g, '') // remove tashkeel
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ');
  return stripped.startsWith('ال') && stripped.length > 3 ? stripped.slice(2) : stripped;
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[crypto.randomInt(0, chars.length)];
  }
  return code;
}

export function defaultRoomSettings(partial?: Partial<RoomSettings>): RoomSettings {
  return {
    mode: partial?.mode ?? 'CLASSIC',
    imposterCount: partial?.imposterCount ?? 1,
    maxPlayers: Math.min(7, Math.max(3, partial?.maxPlayers ?? 7)),
    isRanked: partial?.isRanked ?? false,
    isPrivate: partial?.isPrivate ?? true,
    singlePhoneMode: partial?.singlePhoneMode ?? false,
    enableSpecialRoles: partial?.enableSpecialRoles ?? true,
    enableRandomEvents: partial?.enableRandomEvents ?? true,
    enabledEvents:
      partial?.enabledEvents ?? RANDOM_EVENTS_CATALOG.map((e) => e.id),
    allowCamera: partial?.allowCamera ?? true,
    voiceMode: partial?.voiceMode ?? 'DISCUSSION',
    discussionSeconds: Math.min(300, Math.max(30, partial?.discussionSeconds ?? 120)),
    votingSeconds: Math.min(90, Math.max(20, partial?.votingSeconds ?? 40)),
    category: partial?.category ?? 'الكل',
    difficulty: partial?.difficulty ?? 'ALL',
    customListId: partial?.customListId ?? null,
  };
}

export class GameEngine {
  private rooms = new Map<string, InternalRoom>();
  private userRoomMap = new Map<string, string>();
  private onBroadcast: BroadcastHook;
  private onNotify: NotifyHook;

  constructor(onBroadcast: BroadcastHook, onNotify: NotifyHook) {
    this.onBroadcast = onBroadcast;
    this.onNotify = onNotify;
  }

  public getUserRoomCode(userId: string): string | null {
    return this.userRoomMap.get(userId) ?? null;
  }

  public getRoomLookup(): Map<string, string> {
    return this.userRoomMap;
  }

  public getRoom(code: string): InternalRoom | null {
    return this.rooms.get(code.toUpperCase()) ?? null;
  }

  public listPublicRooms(): Array<{
    code: string;
    hostName: string;
    playersCount: number;
    maxPlayers: number;
    mode: GameMode;
    isRanked: boolean;
    phase: GamePhase;
  }> {
    const out: Array<{
      code: string;
      hostName: string;
      playersCount: number;
      maxPlayers: number;
      mode: GameMode;
      isRanked: boolean;
      phase: GamePhase;
    }> = [];
    for (const room of this.rooms.values()) {
      if (room.settings.isPrivate) continue;
      if (room.players.length >= room.settings.maxPlayers) continue;
      const host = room.players.find((p) => p.id === room.hostId);
      out.push({
        code: room.code,
        hostName: host?.displayName ?? 'قائد',
        playersCount: room.players.length,
        maxPlayers: room.settings.maxPlayers,
        mode: room.settings.mode,
        isRanked: room.settings.isRanked,
        phase: room.phase,
      });
    }
    return out;
  }

  public createRoom(hostId: string, settingsPatch?: Partial<RoomSettings>): InternalRoom {
    // Leave previous room if any
    const prevCode = this.userRoomMap.get(hostId);
    if (prevCode) {
      this.leaveRoom(prevCode, hostId);
    }

    const hostUser = db.getUserById(hostId);
    if (!hostUser) {
      throw new Error('المستخدم غير موجود');
    }

    let code = generateRoomCode();
    while (this.rooms.has(code)) {
      code = generateRoomCode();
    }

    const room: InternalRoom = {
      code,
      hostId,
      roundNumber: 0,
      phase: 'LOBBY',
      phaseEndsAt: null,
      settings: defaultRoomSettings(settingsPatch),
      players: [
        {
          id: hostId,
          displayName: hostUser.displayName,
          isLocalSeat: false,
          isHost: true,
          connected: true,
          isSpectator: false,
          eliminated: false,
          hasViewedCard: false,
          hasConfirmedCard: false,
          hasVoted: false,
          micEnabled: false,
          camEnabled: false,
          isSpeaking: false,
          role: 'CREWMATE',
          assignedWord: null,
          abilityUsed: false,
          abilityResult: null,
          protectedByDoctor: false,
          shieldedByGuard: false,
          scrambledByMaster: false,
        },
      ],
      turnOrder: [],
      activeSpeakerIndex: 0,
      singlePhoneCursorIndex: 0,
      singlePhoneCardRevealed: false,
      secretWordEntry: null,
      imposterIds: [],
      votes: {},
      runoffCandidates: [],
      isRunoff: false,
      activeEvent: null,
      forcedQuestionPair: null,
      eventBonusPoints: 0,
      voteSummary: null,
      roundSummary: null,
      roomChat: [],
      secretImposterChat: [],
      spectatorChat: [],
      timer: null,
      turnTimer: null,
      createdAt: Date.now(),
    };

    this.rooms.set(code, room);
    this.userRoomMap.set(hostId, code);
    return room;
  }

  public playNow(userId: string, ranked: boolean): InternalRoom {
    // Find an open public room in LOBBY matching ranked preference
    for (const room of this.rooms.values()) {
      if (
        !room.settings.isPrivate &&
        room.phase === 'LOBBY' &&
        room.settings.isRanked === ranked &&
        !room.settings.singlePhoneMode &&
        room.players.length < room.settings.maxPlayers
      ) {
        return this.joinRoom(room.code, userId);
      }
    }
    return this.createRoom(userId, { isPrivate: false, isRanked: ranked });
  }

  public joinRoom(rawCode: string, userId: string): InternalRoom {
    const code = rawCode.trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) {
      throw new Error('الغرفة غير موجودة أو انتهت صلاحيتها');
    }
    const user = db.getUserById(userId);
    if (!user) {
      throw new Error('يرجى تسجيل الدخول أولاً');
    }

    const existing = room.players.find((p) => p.id === userId);
    if (existing) {
      existing.connected = true;
      existing.displayName = user.displayName;
      this.userRoomMap.set(userId, code);
      this.onBroadcast(code);
      return room;
    }

    if (room.players.length >= room.settings.maxPlayers) {
      throw new Error('الغرفة ممتلئة حالياً (الحد الأقصى 7 لاعبين)');
    }

    const prevCode = this.userRoomMap.get(userId);
    if (prevCode && prevCode !== code) {
      this.leaveRoom(prevCode, userId);
    }

    const joiningAsSpectator = room.phase !== 'LOBBY';
    room.players.push({
      id: userId,
      displayName: user.displayName,
      isLocalSeat: false,
      isHost: false,
      connected: true,
      isSpectator: joiningAsSpectator,
      eliminated: false,
      hasViewedCard: false,
      hasConfirmedCard: false,
      hasVoted: false,
      micEnabled: false,
      camEnabled: false,
      isSpeaking: false,
      role: 'CREWMATE',
      assignedWord: null,
      abilityUsed: false,
      abilityResult: null,
      protectedByDoctor: false,
      shieldedByGuard: false,
      scrambledByMaster: false,
    });

    this.userRoomMap.set(userId, code);

    const otherIds = room.players
      .filter((p) => !p.isLocalSeat && p.id !== userId)
      .map((p) => p.id);
    const entranceMsg =
      user.equipped.entranceEffectId === 'ee_phantom_smoke'
        ? `تسلل الشبح ${user.displayName} إلى الغرفة!`
        : `انضم ${user.displayName} إلى الغرفة.`;
    this.onNotify(otherIds, {
      type: 'PLAYER_JOIN',
      title: 'لاعب جديد',
      message: entranceMsg,
      roomCode: code,
    });

    this.onBroadcast(code);
    return room;
  }

  public addLocalPlayerSeat(code: string, hostId: string, name: string): void {
    const room = this.getRoom(code);
    if (!room || room.hostId !== hostId) throw new Error('فقط قائد الغرفة يمكنه ذلك');
    if (room.phase !== 'LOBBY') throw new Error('لا يمكن إضافة لاعبين بعد بدء الجولة');
    if (!room.settings.singlePhoneMode) throw new Error('فعّل وضع الهاتف الواحد أولاً');
    if (room.players.length >= room.settings.maxPlayers) {
      throw new Error('وصلت للحد الأقصى للاعبين');
    }
    const clean = name.trim().slice(0, 20);
    if (!clean) throw new Error('اكتب اسم اللاعب');
    const seatId = `local_${crypto.randomUUID().slice(0, 8)}`;
    room.players.push({
      id: seatId,
      displayName: clean,
      isLocalSeat: true,
      isHost: false,
      connected: true,
      isSpectator: false,
      eliminated: false,
      hasViewedCard: false,
      hasConfirmedCard: false,
      hasVoted: false,
      micEnabled: false,
      camEnabled: false,
      isSpeaking: false,
      role: 'CREWMATE',
      assignedWord: null,
      abilityUsed: false,
      abilityResult: null,
      protectedByDoctor: false,
      shieldedByGuard: false,
      scrambledByMaster: false,
    });
    this.onBroadcast(room.code);
  }

  public removeLocalPlayerSeat(code: string, hostId: string, seatId: string): void {
    const room = this.getRoom(code);
    if (!room || room.hostId !== hostId || room.phase !== 'LOBBY') return;
    room.players = room.players.filter((p) => !(p.id === seatId && p.isLocalSeat));
    this.onBroadcast(room.code);
  }

  public markConnectionState(userId: string, connected: boolean): void {
    const code = this.userRoomMap.get(userId);
    if (!code) return;
    const room = this.rooms.get(code);
    if (!room) return;
    const player = room.players.find((p) => p.id === userId);
    if (!player) return;
    player.connected = connected;
    if (!connected) {
      player.isSpeaking = false;
    }
    this.onBroadcast(code);
  }

  public leaveRoom(rawCode: string, userId: string): void {
    const code = rawCode.trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) return;

    room.players = room.players.filter((p) => p.id !== userId);
    if (this.userRoomMap.get(userId) === code) {
      this.userRoomMap.delete(userId);
    }

    const onlineRealPlayers = room.players.filter((p) => !p.isLocalSeat);
    if (onlineRealPlayers.length === 0) {
      this.clearTimers(room);
      this.rooms.delete(code);
      return;
    }

    if (room.hostId === userId) {
      const nextHost = onlineRealPlayers[0];
      room.hostId = nextHost.id;
      nextHost.isHost = true;
    }

    this.onBroadcast(code);
  }

  public kickPlayer(code: string, hostId: string, targetId: string): void {
    const room = this.getRoom(code);
    if (!room) throw new Error('الغرفة غير موجودة');
    if (room.hostId !== hostId) throw new Error('فقط قائد الغرفة يملك صلاحية الطرد');
    if (targetId === hostId) throw new Error('لا يمكن طرد القائد');

    const target = room.players.find((p) => p.id === targetId);
    if (!target) return;

    room.players = room.players.filter((p) => p.id !== targetId);
    if (this.userRoomMap.get(targetId) === room.code) {
      this.userRoomMap.delete(targetId);
    }
    this.onNotify([targetId], {
      type: 'SYSTEM',
      title: 'تمت إزالتك',
      message: `قام قائد الغرفة ${room.code} بإزالتك من الغرفة.`,
    });
    this.onBroadcast(room.code);
  }

  public updateSettings(code: string, hostId: string, patch: Partial<RoomSettings>): void {
    const room = this.getRoom(code);
    if (!room) throw new Error('الغرفة غير موجودة');
    if (room.hostId !== hostId) throw new Error('فقط قائد الغرفة يمكنه تعديل الإعدادات');
    if (room.phase !== 'LOBBY') throw new Error('لا يمكن تغيير الإعدادات أثناء الجولة');

    const merged: RoomSettings = {
      ...room.settings,
      ...patch,
      maxPlayers: Math.min(7, Math.max(3, patch.maxPlayers ?? room.settings.maxPlayers)),
      discussionSeconds: Math.min(300, Math.max(30, patch.discussionSeconds ?? room.settings.discussionSeconds)),
      votingSeconds: Math.min(90, Math.max(20, patch.votingSeconds ?? room.settings.votingSeconds)),
    };

    if (merged.mode === 'DOUBLE_IMPOSTER') {
      merged.imposterCount = 2;
    } else if (merged.imposterCount > 2) {
      merged.imposterCount = 2;
    } else if (merged.imposterCount < 1) {
      merged.imposterCount = 1;
    }

    if (!merged.allowCamera) {
      for (const p of room.players) {
        p.camEnabled = false;
      }
    }

    room.settings = merged;
    this.onBroadcast(room.code);
  }

  public startGame(code: string, hostId: string): void {
    const room = this.getRoom(code);
    if (!room) throw new Error('الغرفة غير موجودة');
    if (room.hostId !== hostId) throw new Error('فقط قائد الغرفة يمكنه بدء الجولة');

    if (room.players.length < 3) {
      throw new Error('تحتاج إلى 3 لاعبين على الأقل لبدء اللعب (من 3 إلى 7 لاعبين)');
    }

    this.clearTimers(room);
    room.roundNumber += 1;

    // Reset players for new round
    for (const p of room.players) {
      p.isSpectator = false;
      p.eliminated = false;
      p.hasViewedCard = false;
      p.hasConfirmedCard = false;
      p.hasVoted = false;
      p.abilityUsed = false;
      p.abilityResult = null;
      p.protectedByDoctor = false;
      p.shieldedByGuard = false;
      p.scrambledByMaster = false;
      p.assignedWord = null;
      p.role = 'CREWMATE';
      if (room.settings.voiceMode === 'DISCUSSION') {
        p.micEnabled = false;
      }
    }

    room.votes = {};
    room.runoffCandidates = [];
    room.isRunoff = false;
    room.voteSummary = null;
    room.roundSummary = null;
    room.activeEvent = null;
    room.forcedQuestionPair = null;
    room.eventBonusPoints = 0;
    room.secretImposterChat = [];
    room.spectatorChat = [];
    room.singlePhoneCursorIndex = 0;
    room.singlePhoneCardRevealed = false;

    // Pick secret word
    const wordEntry = this.pickWordForRoom(room.settings, hostId);
    room.secretWordEntry = wordEntry;

    // Balance imposter count
    let impCount = room.settings.mode === 'DOUBLE_IMPOSTER' ? 2 : room.settings.imposterCount;
    if (room.players.length <= 4 && impCount > 1) {
      impCount = 1; // Balance guard so crew still has majority
    }

    const shuffledPlayers = shuffleArray(room.players);
    const chosenImposters = shuffledPlayers.slice(0, impCount);
    room.imposterIds = chosenImposters.map((p) => p.id);

    const crewPlayers = shuffledPlayers.slice(impCount);

    // Assign roles & words
    chosenImposters.forEach((imp, idx) => {
      if (room.settings.enableSpecialRoles && idx === 0 && room.players.length >= 4) {
        imp.role = 'MASTER_IMPOSTER';
      } else {
        imp.role = 'IMPOSTER';
      }
      if (room.settings.mode === 'SIMILAR_WORDS') {
        imp.assignedWord = wordEntry.similarWord || wordEntry.word;
      } else {
        imp.assignedWord = null;
      }
    });

    const specialCrewPool: SpecialRole[] = room.settings.enableSpecialRoles
      ? ['DETECTIVE', 'DOCTOR', 'GUARD', 'TRICKSTER']
      : [];

    crewPlayers.forEach((crew, idx) => {
      crew.role = specialCrewPool[idx] ?? 'CREWMATE';
      crew.assignedWord = wordEntry.word;
    });

    room.turnOrder = shuffleArray(room.players.map((p) => p.id));
    room.activeSpeakerIndex = 0;

    // Phase 2: DEALING (3 seconds)
    room.phase = 'DEALING';
    room.phaseEndsAt = Date.now() + 3000;

    this.onNotify(
      room.players.filter((p) => !p.isLocalSeat).map((p) => p.id),
      {
        type: 'PHASE',
        title: `بدأت الجولة ${room.roundNumber}`,
        message: 'يتم الآن خلط وتوزيع البطاقات السرية!',
        roomCode: room.code,
      },
    );

    this.onBroadcast(room.code);
    room.timer = setTimeout(() => this.enterReadingPhase(room.code), 3000);
  }

  private pickWordForRoom(settings: RoomSettings, hostId: string): WordEntry {
    let pool: WordEntry[] = [];

    if (settings.customListId) {
      const customList = db.getCustomWordListById(settings.customListId);
      if (customList && customList.words.length > 0) {
        pool = customList.words;
      }
    }

    if (pool.length === 0) {
      // Merge built-in + host's custom lists if category matches
      const userLists = db.getCustomWordListsForUser(hostId);
      const customAll = userLists.flatMap((l) => l.words);
      pool = [...BUILTIN_WORDS, ...customAll];
    }

    if (settings.category && settings.category !== 'الكل') {
      const catPool = pool.filter((w) => w.category === settings.category);
      if (catPool.length > 0) pool = catPool;
    }

    if (settings.difficulty && settings.difficulty !== 'ALL') {
      const diffPool = pool.filter((w) => w.difficulty === settings.difficulty);
      if (diffPool.length > 0) pool = diffPool;
    }

    if (pool.length === 0) pool = BUILTIN_WORDS;
    return pool[crypto.randomInt(0, pool.length)];
  }

  private enterReadingPhase(code: string): void {
    const room = this.getRoom(code);
    if (!room) return;
    this.clearTimers(room);
    room.phase = 'READING';
    // Generous time for reading cards (longer in single phone mode)
    const durationMs = room.settings.singlePhoneMode ? 180000 : 35000;
    room.phaseEndsAt = Date.now() + durationMs;
    this.onBroadcast(room.code);
    room.timer = setTimeout(() => this.enterDiscussionPhase(room.code), durationMs);
  }

  public viewSecretCard(code: string, requesterId: string): SecretPlayerView | null {
    const room = this.getRoom(code);
    if (!room) return null;
    if (room.phase !== 'READING' && room.phase !== 'DISCUSSION') return null;

    if (room.settings.singlePhoneMode && room.phase === 'READING') {
      if (requesterId !== room.hostId) return null;
      const targetPlayer = room.players[room.singlePhoneCursorIndex];
      if (!targetPlayer || targetPlayer.hasConfirmedCard) return null;
      targetPlayer.hasViewedCard = true;
      room.singlePhoneCardRevealed = true;
      this.onBroadcast(room.code);
      return this.buildSecretViewFor(room, targetPlayer);
    }

    const player = room.players.find((p) => p.id === requesterId);
    if (!player || player.isSpectator || player.eliminated) return null;

    // Prevent reopening card in READING once confirmed
    if (player.hasConfirmedCard) {
      return null;
    }

    player.hasViewedCard = true;
    this.onBroadcast(room.code);
    return this.buildSecretViewFor(room, player);
  }

  public confirmCardRead(code: string, requesterId: string): void {
    const room = this.getRoom(code);
    if (!room || room.phase !== 'READING') return;

    if (room.settings.singlePhoneMode) {
      if (requesterId !== room.hostId) return;
      const current = room.players[room.singlePhoneCursorIndex];
      if (current) {
        current.hasViewedCard = true;
        current.hasConfirmedCard = true;
      }
      room.singlePhoneCardRevealed = false;
      if (room.singlePhoneCursorIndex + 1 < room.players.length) {
        room.singlePhoneCursorIndex += 1;
        this.onBroadcast(room.code);
      } else {
        this.enterDiscussionPhase(room.code);
      }
      return;
    }

    const player = room.players.find((p) => p.id === requesterId);
    if (!player || player.isSpectator) return;
    player.hasViewedCard = true;
    player.hasConfirmedCard = true;

    const activePlayers = room.players.filter((p) => !p.isSpectator && !p.eliminated);
    if (activePlayers.every((p) => p.hasConfirmedCard)) {
      this.enterDiscussionPhase(room.code);
    } else {
      this.onBroadcast(room.code);
    }
  }

  private enterDiscussionPhase(code: string): void {
    const room = this.getRoom(code);
    if (!room) return;
    this.clearTimers(room);

    room.phase = 'DISCUSSION';
    let discMs = room.settings.discussionSeconds * 1000;

    // Trigger Random Event if enabled
    if (room.settings.enableRandomEvents && room.settings.enabledEvents.length > 0) {
      const chosenId =
        room.settings.enabledEvents[crypto.randomInt(0, room.settings.enabledEvents.length)];
      const evDef = RANDOM_EVENTS_CATALOG.find((e) => e.id === chosenId) ?? null;
      if (evDef) {
        room.activeEvent = { ...evDef };
        this.applyRandomEvent(room, chosenId);
        if (chosenId === 'TIME_CRUNCH') {
          discMs = Math.max(25000, Math.floor(discMs / 2));
        }
      }
    }

    if (room.settings.voiceMode === 'DISCUSSION' && room.activeEvent?.id !== 'SILENCE') {
      for (const p of room.players) {
        if (!p.isSpectator && !p.eliminated) {
          p.micEnabled = true;
        }
      }
    }

    room.phaseEndsAt = Date.now() + discMs;
    this.onBroadcast(room.code);

    if (room.settings.voiceMode === 'TURN_TALK' || room.activeEvent?.id === 'RAPID_FIRE') {
      this.scheduleNextSpeakerTurn(room);
    }

    room.timer = setTimeout(() => this.enterVotingPhase(room.code), discMs);
  }

  private applyRandomEvent(room: InternalRoom, eventId: RandomEventId): void {
    const active = room.players.filter((p) => !p.isSpectator && !p.eliminated);
    if (eventId === 'SILENCE') {
      for (const p of active) p.micEnabled = false;
      setTimeout(() => {
        const current = this.getRoom(room.code);
        if (!current || current.phase !== 'DISCUSSION') return;
        if (current.activeEvent?.id === 'SILENCE') {
          current.activeEvent = null;
          if (current.settings.voiceMode === 'DISCUSSION') {
            for (const p of current.players) {
              if (!p.isSpectator && !p.eliminated) p.micEnabled = true;
            }
          }
          this.onBroadcast(current.code);
        }
      }, 20000);
    } else if (eventId === 'SHUFFLE_ORDER') {
      room.turnOrder = shuffleArray(active.map((p) => p.id));
      room.activeSpeakerIndex = 0;
    } else if (eventId === 'FORCED_QUESTION' && active.length >= 2) {
      const pair = shuffleArray(active).slice(0, 2);
      room.forcedQuestionPair = { askerId: pair[0].id, targetId: pair[1].id };
    } else if (eventId === 'SUSPICION' && active.length >= 1) {
      const suspect = active[crypto.randomInt(0, active.length)];
      const idx = room.turnOrder.indexOf(suspect.id);
      if (idx >= 0) room.activeSpeakerIndex = idx;
    } else if (eventId === 'SUDDEN_CHALLENGE') {
      room.eventBonusPoints = 50;
    }
  }

  private scheduleNextSpeakerTurn(room: InternalRoom): void {
    if (room.turnTimer) clearTimeout(room.turnTimer);
    const interval = room.activeEvent?.id === 'RAPID_FIRE' ? 10000 : 18000;
    room.turnTimer = setTimeout(() => {
      const current = this.getRoom(room.code);
      if (!current || current.phase !== 'DISCUSSION') return;
      if (current.turnOrder.length > 0) {
        current.activeSpeakerIndex = (current.activeSpeakerIndex + 1) % current.turnOrder.length;
        this.onBroadcast(current.code);
        this.scheduleNextSpeakerTurn(current);
      }
    }, interval);
  }

  public advanceTurnSpeaker(code: string, requesterId: string): void {
    const room = this.getRoom(code);
    if (!room || room.phase !== 'DISCUSSION') return;
    const currentSpeakerId = room.turnOrder[room.activeSpeakerIndex];
    if (requesterId !== room.hostId && requesterId !== currentSpeakerId) return;
    if (room.turnOrder.length > 0) {
      room.activeSpeakerIndex = (room.activeSpeakerIndex + 1) % room.turnOrder.length;
      this.onBroadcast(room.code);
    }
  }

  public useSpecialAbility(code: string, actorId: string, targetId: string): string {
    const room = this.getRoom(code);
    if (!room || room.phase !== 'DISCUSSION') {
      throw new Error('يمكن استخدام القدرات الخاصة أثناء مرحلة النقاش فقط');
    }
    const actor = room.players.find((p) => p.id === actorId);
    const target = room.players.find((p) => p.id === targetId);
    if (!actor || !target || actor.eliminated || actor.isSpectator) {
      throw new Error('اللاعب غير متاح');
    }
    if (actor.abilityUsed) {
      throw new Error('لقد استخدمت قدرتك بالفعل في هذه الجولة');
    }

    let resultMsg = '';
    if (actor.role === 'DETECTIVE') {
      if (target.id === actor.id) throw new Error('اختر لاعباً آخر للتحقيق معه');
      const isSuspicious =
        !target.scrambledByMaster &&
        (target.role === 'IMPOSTER' || target.role === 'MASTER_IMPOSTER');
      resultMsg = isSuspicious
        ? `نتيجة التحقيق: ${target.displayName} مشتبه به بشدة (إمبوستر)!`
        : `نتيجة التحقيق: يبدو أن ${target.displayName} بريء أو مموه.`;
    } else if (actor.role === 'DOCTOR') {
      target.protectedByDoctor = true;
      resultMsg = `قمت بحماية ${target.displayName} طبياً ضد الطرد في هذا التصويت.`;
    } else if (actor.role === 'GUARD') {
      target.shieldedByGuard = true;
      resultMsg = `قمت بتحصين ${target.displayName} بدرع الحارس من التخريب.`;
    } else if (actor.role === 'MASTER_IMPOSTER') {
      if (!target.shieldedByGuard) {
        target.scrambledByMaster = true;
      }
      resultMsg = `تم تفعيل التشويش التكتيكي على ${target.displayName} لإرباك المحقق.`;
    } else if (actor.role === 'TRICKSTER') {
      target.scrambledByMaster = true;
      resultMsg = `قمت بزرع الشكوك حول ${target.displayName} لإرباك الطاولة!`;
    } else {
      throw new Error('دورك لا يملك قدرة خاصة');
    }

    actor.abilityUsed = true;
    actor.abilityResult = resultMsg;
    this.onBroadcast(room.code);
    return resultMsg;
  }

  public startVotingNow(code: string, hostId: string): void {
    const room = this.getRoom(code);
    if (!room || room.hostId !== hostId) return;
    if (room.phase === 'DISCUSSION') {
      this.enterVotingPhase(room.code);
    }
  }

  private enterVotingPhase(code: string): void {
    const room = this.getRoom(code);
    if (!room) return;
    this.clearTimers(room);

    room.phase = 'VOTING';
    room.votes = {};
    for (const p of room.players) {
      p.hasVoted = false;
      if (room.settings.voiceMode === 'DISCUSSION') {
        p.micEnabled = false;
      }
    }

    const voteMs = room.settings.votingSeconds * 1000;
    room.phaseEndsAt = Date.now() + voteMs;

    this.onNotify(
      room.players.filter((p) => !p.isLocalSeat).map((p) => p.id),
      {
        type: 'PHASE',
        title: room.isRunoff ? 'جولة تصويت حاسمة' : 'بدأ التصويت السري',
        message: 'اختر اللاعب الذي تشك أنه الإمبوستر قبل انتهاء الوقت!',
        roomCode: room.code,
      },
    );

    this.onBroadcast(room.code);
    room.timer = setTimeout(() => this.tallyVotes(room.code), voteMs);
  }

  public castVote(code: string, voterId: string, targetId: string): void {
    const room = this.getRoom(code);
    if (!room || room.phase !== 'VOTING') throw new Error('التصويت غير متاح الآن');

    const voter = room.players.find((p) => p.id === voterId);
    if (!voter || voter.isSpectator || voter.eliminated) {
      throw new Error('لا يمكنك التصويت كمشاهد');
    }
    if (room.votes[voterId]) {
      throw new Error('لقد أدليت بصوتك بالفعل');
    }
    if (voterId === targetId) {
      throw new Error('لا يمكنك التصويت ضد نفسك');
    }

    const target = room.players.find((p) => p.id === targetId);
    if (!target || target.isSpectator || target.eliminated) {
      throw new Error('الهدف غير صالح للتصويت');
    }
    if (room.isRunoff && !room.runoffCandidates.includes(targetId)) {
      throw new Error('التصويت محصور بالمتعادلين فقط');
    }

    room.votes[voterId] = targetId;
    voter.hasVoted = true;

    const activeVoters = room.players.filter((p) => !p.isSpectator && !p.eliminated);
    if (activeVoters.every((p) => p.hasVoted)) {
      this.tallyVotes(room.code);
    } else {
      this.onBroadcast(room.code);
    }
  }

  public castSinglePhoneVotes(code: string, hostId: string, votes: Record<string, string>): void {
    const room = this.getRoom(code);
    if (!room || room.hostId !== hostId || !room.settings.singlePhoneMode) return;
    if (room.phase !== 'VOTING') return;
    for (const [voterId, targetId] of Object.entries(votes)) {
      if (voterId !== targetId) {
        room.votes[voterId] = targetId;
        const p = room.players.find((pl) => pl.id === voterId);
        if (p) p.hasVoted = true;
      }
    }
    this.tallyVotes(room.code);
  }

  private tallyVotes(code: string): void {
    const room = this.getRoom(code);
    if (!room || room.phase !== 'VOTING') return;
    this.clearTimers(room);

    const tallies: Record<string, number> = {};
    for (const targetId of Object.values(room.votes)) {
      tallies[targetId] = (tallies[targetId] ?? 0) + 1;
    }

    let maxVotes = 0;
    let leaders: string[] = [];
    for (const [candidateId, count] of Object.entries(tallies)) {
      if (count > maxVotes) {
        maxVotes = count;
        leaders = [candidateId];
      } else if (count === maxVotes) {
        leaders.push(candidateId);
      }
    }

    // Handle tie with runoff vote once
    if (leaders.length > 1 && !room.isRunoff && maxVotes > 0) {
      room.isRunoff = true;
      room.runoffCandidates = leaders;
      room.voteSummary = {
        tallies,
        eliminatedId: null,
        isTie: true,
        isRunoff: true,
        runoffCandidates: leaders,
      };
      this.enterVotingPhase(room.code);
      return;
    }

    let eliminatedId: string | null = leaders.length === 1 && maxVotes > 0 ? leaders[0] : null;
    if (eliminatedId) {
      const victim = room.players.find((p) => p.id === eliminatedId);
      if (victim && victim.protectedByDoctor) {
        // Doctor protection saves once
        eliminatedId = null;
      } else if (victim) {
        victim.eliminated = true;
      }
    }

    room.voteSummary = {
      tallies,
      eliminatedId,
      isTie: leaders.length > 1,
      isRunoff: room.isRunoff,
      runoffCandidates: room.runoffCandidates,
    };

    room.phase = 'REVEAL';
    room.phaseEndsAt = Date.now() + 5000;
    this.onBroadcast(room.code);

    room.timer = setTimeout(() => this.afterRevealTransition(room.code), 5000);
  }

  private afterRevealTransition(code: string): void {
    const room = this.getRoom(code);
    if (!room) return;
    this.clearTimers(room);

    const elimId = room.voteSummary?.eliminatedId;
    const eliminatedPlayer = elimId ? room.players.find((p) => p.id === elimId) : null;
    const caughtAnImposter = Boolean(
      eliminatedPlayer && room.imposterIds.includes(eliminatedPlayer.id),
    );

    const remainingImposters = room.players.filter(
      (p) => !p.eliminated && !p.isSpectator && room.imposterIds.includes(p.id),
    );
    const remainingCrew = room.players.filter(
      (p) => !p.eliminated && !p.isSpectator && !room.imposterIds.includes(p.id),
    );

    // If an imposter was caught AND all imposters are now caught -> imposter gets last chance word guess!
    if (caughtAnImposter && remainingImposters.length === 0) {
      room.phase = 'WORD_GUESS';
      room.phaseEndsAt = Date.now() + 25000;
      this.onBroadcast(room.code);
      room.timer = setTimeout(() => {
        this.finalizeRound(
          room.code,
          'CREW',
          'انتهى وقت تخمين الكلمة — انتصر المحققون!',
          null,
          false,
        );
      }, 25000);
      return;
    }

    // If imposters outnumber or equal crew -> Imposters win immediately
    if (remainingImposters.length >= remainingCrew.length) {
      this.finalizeRound(
        room.code,
        'IMPOSTER',
        'تمكن الإمبوستر من التسلل وتقليص عدد الفريق!',
        null,
        false,
      );
      return;
    }

    // If Double Imposter and 1 imposter still remains, or wrong player voted out -> continue next discussion if >= 3 alive, else imposters win
    const aliveCount = room.players.filter((p) => !p.eliminated && !p.isSpectator).length;
    if (aliveCount >= 3) {
      room.isRunoff = false;
      room.runoffCandidates = [];
      this.enterDiscussionPhase(room.code);
    } else {
      this.finalizeRound(
        room.code,
        'IMPOSTER',
        'لم يتبق عدد كافٍ لكشف الإمبوستر — فاز الإمبوستر بالخداع!',
        null,
        false,
      );
    }
  }

  public submitImposterGuess(code: string, playerId: string, guessText: string): void {
    const room = this.getRoom(code);
    if (!room || room.phase !== 'WORD_GUESS') throw new Error('ليست مرحلة تخمين الكلمة');
    if (!room.imposterIds.includes(playerId) && !(room.settings.singlePhoneMode && playerId === room.hostId)) {
      throw new Error('فقط الإمبوستر يحق له تخمين الكلمة');
    }

    const secret = room.secretWordEntry?.word ?? '';
    const isMatch = normalizeArabicWord(guessText) === normalizeArabicWord(secret);

    if (isMatch) {
      this.finalizeRound(
        room.code,
        'IMPOSTER',
        `انكشف الإمبوستر لكنه خطف الفوز بتخمين الكلمة السرية «${secret}»!`,
        guessText.trim(),
        true,
      );
    } else {
      this.finalizeRound(
        room.code,
        'CREW',
        `أخطأ الإمبوستر في تخمين الكلمة («${guessText.trim()}») — الكلمة كانت «${secret}»!`,
        guessText.trim(),
        false,
      );
    }
  }

  private finalizeRound(
    code: string,
    winnerSide: 'CREW' | 'IMPOSTER',
    reason: string,
    imposterGuess: string | null,
    imposterGuessedCorrectly: boolean,
  ): void {
    const room = this.getRoom(code);
    if (!room) return;
    this.clearTimers(room);

    room.phase = 'ROUND_END';
    room.phaseEndsAt = null;
    const secretWord = room.secretWordEntry?.word ?? '';

    const rewardsByPlayer: RoundSummary['rewardsByPlayer'] = {};
    const realPlayerIds = room.players.filter((p) => !p.isLocalSeat).map((p) => p.id);

    for (const p of room.players) {
      if (p.isLocalSeat) continue;
      const isImp = room.imposterIds.includes(p.id);
      const won = (winnerSide === 'IMPOSTER' && isImp) || (winnerSide === 'CREW' && !isImp);
      const votedCorrectly =
        !isImp && room.votes[p.id] && room.imposterIds.includes(room.votes[p.id]);

      let xp = won ? 90 : 35;
      let coins = won ? 70 : 25;
      if (votedCorrectly) {
        xp += 25;
        coins += 20;
      }
      if (isImp && imposterGuessedCorrectly) {
        xp += 60;
        coins += 50;
      }
      if (room.eventBonusPoints > 0 && won) {
        xp += room.eventBonusPoints;
        coins += 30;
      }

      const mmrDelta = room.settings.isRanked ? (won ? 28 : -16) : 0;

      const user = db.getUserById(p.id);
      const newlyUnlocked: string[] = [];

      if (user) {
        user.stats.gamesPlayed += 1;
        user.stats.dailyRoundsToday += 1;
        if (won) {
          user.stats.wins += 1;
          user.stats.dailyWinsToday += 1;
          if (isImp) user.stats.imposterWins += 1;
          else user.stats.crewWins += 1;
        }
        if (isImp) user.stats.imposterGames += 1;
        if (votedCorrectly) user.stats.correctVotes += 1;
        if (isImp && imposterGuessedCorrectly) user.stats.wordsGuessed += 1;

        const hasFriendInRoom = realPlayerIds.some(
          (otherId) => otherId !== p.id && user.friends.includes(otherId),
        );
        if (hasFriendInRoom) user.stats.friendsGames += 1;

        // Update daily challenges
        for (const dc of user.dailyChallenges) {
          if (dc.id === 'dc_play_3') dc.progress = Math.min(dc.target, dc.progress + 1);
          if (dc.id === 'dc_win_2' && won) dc.progress = Math.min(dc.target, dc.progress + 1);
          if (dc.id === 'dc_catch_imposter' && votedCorrectly) dc.progress = Math.min(dc.target, dc.progress + 1);
          if (dc.id === 'dc_win_imposter' && won && isImp) dc.progress = Math.min(dc.target, dc.progress + 1);
          if (dc.id === 'dc_guess_word' && isImp && imposterGuessedCorrectly) dc.progress = Math.min(dc.target, dc.progress + 1);
          if (dc.id === 'dc_play_friends' && hasFriendInRoom) dc.progress = Math.min(dc.target, dc.progress + 1);
        }

        // Check achievements
        const checkAch = (id: string, condition: boolean) => {
          if (condition && !user.unlockedAchievements.includes(id)) {
            user.unlockedAchievements.push(id);
            newlyUnlocked.push(id);
            const def = ACHIEVEMENTS_CATALOG.find((a) => a.id === id);
            if (def) {
              xp += def.rewardXp;
              coins += def.rewardCoins;
            }
          }
        };

        checkAch('ach_first_win', user.stats.wins >= 1);
        checkAch('ach_hawk_eye', user.stats.correctVotes >= 5);
        checkAch('ach_master_deception', user.stats.imposterWins >= 3);
        checkAch('ach_word_hunter', user.stats.wordsGuessed >= 1);
        checkAch('ach_veteran_10', user.stats.gamesPlayed >= 10);
        checkAch('ach_social_squad', hasFriendInRoom);

        db.addXpAndCoins(p.id, xp, coins, mmrDelta);
        db.addMatchRecord(p.id, {
          id: `m_${crypto.randomUUID().slice(0, 10)}`,
          roomCode: room.code,
          mode: room.settings.mode,
          isRanked: room.settings.isRanked,
          won,
          role: p.role,
          secretWord,
          winnerSide,
          xpEarned: xp,
          coinsEarned: coins,
          mmrDelta,
          playersCount: room.players.length,
          playedAt: Date.now(),
        });
      }

      rewardsByPlayer[p.id] = {
        xp,
        coins,
        mmrDelta,
        newlyUnlockedAchievements: newlyUnlocked,
      };

      if (newlyUnlocked.length > 0) {
        this.onNotify([p.id], {
          type: 'ACHIEVEMENT',
          title: 'إنجاز جديد!',
          message: `فتحت ${newlyUnlocked.length} إنجازاً جديداً وحصلت على مكافآت!`,
          roomCode: room.code,
        });
      }
    }

    room.roundSummary = {
      winnerSide,
      reason,
      secretWord,
      imposterIds: room.imposterIds,
      imposterGuess,
      imposterGuessedCorrectly,
      rewardsByPlayer,
    };

    this.onBroadcast(room.code);
  }

  public resetToLobby(code: string, hostId: string): void {
    const room = this.getRoom(code);
    if (!room || room.hostId !== hostId) return;
    this.clearTimers(room);
    room.phase = 'LOBBY';
    room.phaseEndsAt = null;
    room.voteSummary = null;
    room.roundSummary = null;
    room.activeEvent = null;
    room.forcedQuestionPair = null;
    for (const p of room.players) {
      p.isSpectator = false;
      p.eliminated = false;
      p.hasViewedCard = false;
      p.hasConfirmedCard = false;
      p.hasVoted = false;
    }
    this.onBroadcast(room.code);
  }

  public addChatMessage(
    code: string,
    senderId: string,
    text: string,
    channel: 'ROOM' | 'IMPOSTER_SECRET' | 'SPECTATOR',
    emoji?: string,
  ): ChatMessage {
    const room = this.getRoom(code);
    if (!room) throw new Error('الغرفة غير موجودة');
    const player = room.players.find((p) => p.id === senderId);
    if (!player) throw new Error('لست عضواً في هذه الغرفة');

    // Enforce channel access control!
    if (channel === 'IMPOSTER_SECRET') {
      const isImp = player.role === 'IMPOSTER' || player.role === 'MASTER_IMPOSTER';
      if (!isImp || player.isSpectator) {
        throw new Error('غير مصرح لك بدخول القناة السرية للإمبوستر');
      }
    }
    if (channel === 'SPECTATOR' && !player.isSpectator && !player.eliminated) {
      throw new Error('هذه القناة للمشاهدين فقط');
    }

    const cleanText = text.trim().slice(0, 240);
    if (!cleanText && !emoji) throw new Error('الرسالة فارغة');

    const msg: ChatMessage = {
      id: `cm_${crypto.randomUUID().slice(0, 8)}`,
      senderId,
      senderName: player.displayName,
      text: cleanText,
      channel,
      emoji,
      createdAt: Date.now(),
    };

    if (channel === 'IMPOSTER_SECRET') {
      room.secretImposterChat.push(msg);
      if (room.secretImposterChat.length > 60) room.secretImposterChat.shift();
    } else if (channel === 'SPECTATOR') {
      room.spectatorChat.push(msg);
      if (room.spectatorChat.length > 60) room.spectatorChat.shift();
    } else {
      room.roomChat.push(msg);
      if (room.roomChat.length > 100) room.roomChat.shift();
    }

    this.onBroadcast(room.code);
    return msg;
  }

  public setVoiceState(
    code: string,
    playerId: string,
    patch: { micEnabled?: boolean; camEnabled?: boolean; isSpeaking?: boolean },
  ): void {
    const room = this.getRoom(code);
    if (!room) return;
    const player = room.players.find((p) => p.id === playerId);
    if (!player) return;

    if (typeof patch.micEnabled === 'boolean') {
      const autoMuteLocked =
        room.settings.voiceMode === 'DISCUSSION' &&
        (room.phase === 'DEALING' || room.phase === 'READING' || room.phase === 'VOTING');
      const silenceEventLocked =
        room.phase === 'DISCUSSION' && room.activeEvent?.id === 'SILENCE';
      player.micEnabled =
        autoMuteLocked || silenceEventLocked || player.isSpectator || player.eliminated
          ? false
          : patch.micEnabled;
    }
    if (typeof patch.camEnabled === 'boolean') {
      player.camEnabled = room.settings.allowCamera ? patch.camEnabled : false;
    }
    if (typeof patch.isSpeaking === 'boolean') {
      player.isSpeaking = player.micEnabled ? patch.isSpeaking : false;
    }
    this.onBroadcast(room.code);
  }

  public canAccessSecretVoice(code: string, userId: string): boolean {
    const room = this.getRoom(code);
    if (!room) return false;
    const player = room.players.find((p) => p.id === userId);
    if (!player || player.isSpectator || player.eliminated) return false;
    return player.role === 'IMPOSTER' || player.role === 'MASTER_IMPOSTER';
  }

  private buildSecretViewFor(room: InternalRoom, player: InternalPlayer): SecretPlayerView {
    const isImp = room.imposterIds.includes(player.id);
    const fellowImposters = isImp
      ? room.players
          .filter((p) => p.id !== player.id && room.imposterIds.includes(p.id))
          .map((p) => ({ id: p.id, displayName: p.displayName }))
      : [];

    let hintText: string | null = null;
    if (player.role === 'MASTER_IMPOSTER' && room.secretWordEntry?.hint) {
      hintText = `تلميح المحترف: ${room.secretWordEntry.hint}`;
    } else if (room.activeEvent?.id === 'INVESTIGATION' && room.secretWordEntry?.word) {
      const firstChar = room.secretWordEntry.word.charAt(0);
      hintText = `كشف التحقيق: الكلمة تبدأ بحرف «${firstChar}» (${room.secretWordEntry.category})`;
    }

    return {
      playerId: player.id,
      role: player.role,
      isImposter: isImp,
      secretWord: player.assignedWord,
      categoryLabel: room.secretWordEntry?.category ?? 'عام',
      hintText,
      fellowImposters,
      abilityUsed: player.abilityUsed,
      abilityResult: player.abilityResult,
      protectedByDoctor: player.protectedByDoctor,
    };
  }

  public getPublicStateFor(code: string, viewerId: string): RoomPublicState | null {
    const room = this.getRoom(code);
    if (!room) return null;

    const viewer = room.players.find((p) => p.id === viewerId);
    const viewerIsImposter = Boolean(
      viewer &&
        !viewer.isSpectator &&
        !viewer.eliminated &&
        (viewer.role === 'IMPOSTER' || viewer.role === 'MASTER_IMPOSTER'),
    );
    const revealAllRoles = room.phase === 'ROUND_END';

    const publicPlayers: RoomPlayerPublic[] = room.players.map((p) => {
      const user = !p.isLocalSeat ? db.getUserById(p.id) : null;
      const shouldRevealRole =
        revealAllRoles ||
        (room.phase === 'REVEAL' && room.voteSummary?.eliminatedId === p.id) ||
        (room.phase === 'WORD_GUESS' && p.eliminated);
      return {
        id: p.id,
        displayName: p.displayName,
        isHost: p.isHost,
        connected: p.connected,
        isSpectator: p.isSpectator,
        eliminated: p.eliminated,
        hasViewedCard: p.hasViewedCard,
        hasVoted: p.hasVoted,
        micEnabled: p.micEnabled,
        camEnabled: p.camEnabled,
        isSpeaking: p.isSpeaking,
        equipped: user?.equipped ?? DEFAULT_EQUIPPED,
        level: user?.level ?? 1,
        rankTier: user?.rankTier ?? 'برونزي',
        roleRevealed: shouldRevealRole ? p.role : undefined,
      };
    });

    // Strict zero-leak secret handling!
    let selfSecret: SecretPlayerView | null = null;
    if (viewer && !viewer.isSpectator && !viewer.eliminated && room.phase !== 'LOBBY' && room.phase !== 'DEALING') {
      // Only send secret word if player has already viewed their card or is in discussion/voting/word_guess!
      // Prevents DevTools network inspection before flipping card!
      if (!room.settings.singlePhoneMode && (viewer.hasViewedCard || room.phase === 'WORD_GUESS')) {
        selfSecret = this.buildSecretViewFor(room, viewer);
      }
    }

    const canSeeSpectatorChat = Boolean(viewer && (viewer.isSpectator || viewer.eliminated || revealAllRoles));

    return {
      code: room.code,
      hostId: room.hostId,
      roundNumber: room.roundNumber,
      phase: room.phase,
      phaseEndsAt: room.phaseEndsAt,
      settings: room.settings,
      players: publicPlayers,
      turnOrder: room.turnOrder,
      activeSpeakerIndex: room.activeSpeakerIndex,
      singlePhoneCursorIndex: room.singlePhoneCursorIndex,
      activeEvent: room.activeEvent,
      forcedQuestionPair: room.forcedQuestionPair,
      eventBonusPoints: room.eventBonusPoints,
      isRunoff: room.isRunoff,
      runoffCandidates: room.runoffCandidates,
      voteSummary: room.voteSummary,
      roundSummary: room.roundSummary,
      roomChat: room.roomChat,
      secretImposterChat: viewerIsImposter || revealAllRoles ? room.secretImposterChat : [],
      spectatorChat: canSeeSpectatorChat ? room.spectatorChat : [],
      selfSecret,
    };
  }

  private clearTimers(room: InternalRoom): void {
    if (room.timer) {
      clearTimeout(room.timer);
      room.timer = null;
    }
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = null;
    }
  }
}
