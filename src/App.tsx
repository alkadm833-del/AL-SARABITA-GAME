import React, { useCallback, useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Bell,
  BookOpen,
  CalendarCheck,
  Coins,
  DoorOpen,
  History,
  LogOut,
  Play,
  PlusCircle,
  Settings,
  ShoppingBag,
  Trophy,
  User,
  Users,
  X,
} from 'lucide-react';
import type {
  CustomWordList,
  DirectMessage,
  GameNotification,
  PublicPlayerSummary,
  RoomPublicState,
  SecretPlayerView,
  UserProfile,
} from '../shared/types.ts';
import { api, setAuthToken } from './services/api.ts';
import { soundFx } from './services/soundFx.ts';
import { useGameSocket, type RtcSignalMessage } from './hooks/useGameSocket.ts';
import { useWebRTCVoice } from './hooks/useWebRTCVoice.ts';
import { AuthView } from './components/AuthView.tsx';
import { RoomArena } from './components/RoomArena.tsx';
import { FriendsPanel } from './components/FriendsPanel.tsx';
import { ShopAndProfile } from './components/ShopAndProfile.tsx';
import { WordLibraryPanel } from './components/WordLibraryPanel.tsx';
import {
  DailyChallengesPanel,
  MatchHistoryPanel,
  RankingPanel,
  SettingsPanel,
} from './components/RankingAndExtras.tsx';
import { PlayerAvatar } from './components/PlayerAvatar.tsx';

type NavSection =
  | 'HOME'
  | 'FRIENDS'
  | 'SHOP'
  | 'RANKING'
  | 'PROFILE'
  | 'CHALLENGES'
  | 'WORDS'
  | 'HISTORY'
  | 'SETTINGS';

export default function App() {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [room, setRoom] = useState<RoomPublicState | null>(null);
  const [section, setSection] = useState<NavSection>('HOME');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [publicRooms, setPublicRooms] = useState<
    Array<{
      code: string;
      hostName: string;
      playersCount: number;
      maxPlayers: number;
      mode: string;
      isRanked: boolean;
      phase: string;
    }>
  >([]);
  const [customLists, setCustomLists] = useState<CustomWordList[]>([]);
  const [friends, setFriends] = useState<PublicPlayerSummary[]>([]);
  const [cardSecret, setCardSecret] = useState<SecretPlayerView | null>(null);
  const [abilityFeedback, setAbilityFeedback] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<GameNotification[]>([]);
  const [incomingDm, setIncomingDm] = useState<DirectMessage | null>(null);
  const [pendingRoomCode, setPendingRoomCode] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('room')?.trim().toUpperCase() || null;
  });
  const [busyAction, setBusyAction] = useState(false);

  const pushNotification = useCallback((notif: GameNotification) => {
    soundFx.playNotify();
    setNotifications((prev) => [notif, ...prev].slice(0, 4));
    setTimeout(() => {
      setNotifications((prev) => prev.filter((n) => n.id !== notif.id));
    }, 6500);
  }, []);

  const notifyLocal = useCallback(
    (title: string, message: string) => {
      pushNotification({
        id: `local_${Date.now()}_${Math.random()}`,
        type: 'SYSTEM',
        title,
        message,
        createdAt: Date.now(),
      });
    },
    [pushNotification],
  );

  // Ref bridge so socket handler can forward RTC signals without circular hook init
  const rtcHandlerRef = React.useRef<(msg: RtcSignalMessage) => void>(() => {});

  const { reconnecting, send: sendWs } = useGameSocket({
    token,
    onRoomState: (nextState) => {
      setRoom(nextState);
      if (nextState.phase === 'ROUND_END') {
        api
          .me()
          .then((res) => setUser(res.user))
          .catch(() => {});
      }
    },
    onRoomLeft: () => {
      setRoom(null);
      setCardSecret(null);
      setAbilityFeedback(null);
    },
    onCardSecret: (sec) => {
      setCardSecret(sec);
    },
    onAbilityResult: (text) => {
      setAbilityFeedback(text);
    },
    onNotification: (notif) => {
      pushNotification(notif);
    },
    onDirectMessage: (msg) => {
      setIncomingDm(msg);
      if (msg.fromId !== user?.id) {
        notifyLocal(`رسالة من ${msg.fromName}`, msg.text);
      }
    },
    onRtcSignal: (msg) => {
      rtcHandlerRef.current(msg);
    },
    onError: (errText) => {
      notifyLocal('تنبيه', errText);
    },
  });

  const voice = useWebRTCVoice({
    room,
    selfId: user?.id ?? null,
    sendWs,
  });

  useEffect(() => {
    rtcHandlerRef.current = voice.handleIncomingSignal;
  }, [voice.handleIncomingSignal]);

  const refreshAuxiliaryData = useCallback(async () => {
    if (!token) return;
    try {
      const [wordsRes, friendsRes, roomsRes] = await Promise.all([
        api.getWords(),
        api.getFriends(),
        api.listPublicRooms(),
      ]);
      setCustomLists(wordsRes.customLists);
      setFriends(friendsRes.friends);
      setPublicRooms(roomsRes.rooms);
    } catch {
      // ignore transient
    }
  }, [token]);

  useEffect(() => {
    if (!token) return;
    void refreshAuxiliaryData();
  }, [token, section, refreshAuxiliaryData]);

  // Auto-join invited room if ?room=CODE was present before auth
  useEffect(() => {
    if (!token || !user || !pendingRoomCode || room) return;
    const code = pendingRoomCode;
    setPendingRoomCode(null);
    api
      .joinRoom(code)
      .then((res) => {
        setRoom(res.state);
        window.history.replaceState({}, '', '/');
      })
      .catch((err) => {
        notifyLocal('تعذر الانضمام', err instanceof Error ? err.message : 'الغرفة غير متاحة');
      });
  }, [token, user, pendingRoomCode, room, notifyLocal]);

  const handleAuthenticated = (newToken: string, authedUser: UserProfile) => {
    setAuthToken(newToken);
    setToken(newToken);
    setUser(authedUser);
  };

  const handlePlayNow = async (ranked: boolean) => {
    setBusyAction(true);
    try {
      const res = await api.playNow(ranked);
      setRoom(res.state);
    } catch (err) {
      notifyLocal('خطأ', err instanceof Error ? err.message : 'تعذر بدء اللعب السريع');
    } finally {
      setBusyAction(false);
    }
  };

  const handleCreateRoom = async (singlePhoneMode = false) => {
    setBusyAction(true);
    try {
      const res = await api.createRoom({ singlePhoneMode, isPrivate: true });
      setRoom(res.state);
    } catch (err) {
      notifyLocal('خطأ', err instanceof Error ? err.message : 'تعذر إنشاء الغرفة');
    } finally {
      setBusyAction(false);
    }
  };

  const handleJoinByCode = async (codeOverride?: string) => {
    const code = (codeOverride ?? joinCodeInput).trim().toUpperCase();
    if (!code) {
      notifyLocal('تنبيه', 'أدخل رمز الغرفة أولاً');
      return;
    }
    setBusyAction(true);
    try {
      const res = await api.joinRoom(code);
      setRoom(res.state);
      setJoinCodeInput('');
    } catch (err) {
      notifyLocal('خطأ', err instanceof Error ? err.message : 'تعذر الانضمام للغرفة');
    } finally {
      setBusyAction(false);
    }
  };

  if (!token || !user) {
    return (
      <AuthView
        pendingRoomCode={pendingRoomCode}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      {/* Global In-Game Notification Stack */}
      <div className="fixed bottom-4 left-4 z-50 space-y-2 max-w-xs w-full pointer-events-none">
        <AnimatePresence>
          {notifications.map((n) => (
            <motion.div
              key={n.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              className="pointer-events-auto p-3.5 rounded-2xl bg-[#161224]/95 border border-violet-500/40 shadow-2xl space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-extrabold text-white">
                  <Bell className="w-3.5 h-3.5 text-rose-400" />
                  <span>{n.title}</span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setNotifications((prev) => prev.filter((item) => item.id !== n.id))
                  }
                  className="text-zinc-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <p className="text-xs text-zinc-300 leading-relaxed">{n.message}</p>
              {n.type === 'INVITE' && n.roomCode && !room && (
                <button
                  type="button"
                  onClick={() => handleJoinByCode(n.roomCode)}
                  className="w-full py-1.5 rounded-lg bg-violet-700 hover:bg-violet-600 text-white text-xs font-bold cursor-pointer"
                >
                  انضمام إلى الغرفة {n.roomCode}
                </button>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Top Navigation Bar (Strict 3-Zone Contract) */}
      <header className="sticky top-0 z-40 bg-[#07060B]/90 backdrop-blur-md border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Title */}
          <button
            type="button"
            onClick={() => setSection('HOME')}
            className="text-xl font-black tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            السرابتة
          </button>

          {/* Zone 2: Concise Single-Line Navigation Links */}
          {!room && (
            <nav className="hidden md:flex items-center gap-6 text-sm font-semibold text-zinc-300">
              <button
                type="button"
                onClick={() => setSection('HOME')}
                className={`hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  section === 'HOME' ? 'text-white underline underline-offset-8 decoration-rose-500' : ''
                }`}
              >
                الرئيسية
              </button>
              <button
                type="button"
                onClick={() => setSection('FRIENDS')}
                className={`hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  section === 'FRIENDS' ? 'text-white underline underline-offset-8 decoration-rose-500' : ''
                }`}
              >
                الأصدقاء
              </button>
              <button
                type="button"
                onClick={() => setSection('SHOP')}
                className={`hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  section === 'SHOP' ? 'text-white underline underline-offset-8 decoration-rose-500' : ''
                }`}
              >
                المتجر
              </button>
              <button
                type="button"
                onClick={() => setSection('RANKING')}
                className={`hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  section === 'RANKING' ? 'text-white underline underline-offset-8 decoration-rose-500' : ''
                }`}
              >
                التصنيف
              </button>
              <button
                type="button"
                onClick={() => setSection('WORDS')}
                className={`hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  section === 'WORDS' ? 'text-white underline underline-offset-8 decoration-rose-500' : ''
                }`}
              >
                الكلمات
              </button>
            </nav>
          )}

          {/* Zone 3: Single Primary Action */}
          <div className="shrink-0">
            {room ? (
              <span className="text-xs font-mono-code text-zinc-300 whitespace-nowrap shrink-0">
                ROOM {room.code}
              </span>
            ) : (
              <button
                type="button"
                disabled={busyAction}
                onClick={() => handlePlayNow(false)}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
              >
                العب الآن
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Active Game Room OR Main Dashboard */}
      {room ? (
        <main className="flex-1">
          <RoomArena
            room={room}
            user={user}
            cardSecret={cardSecret}
            abilityFeedback={abilityFeedback}
            reconnecting={reconnecting}
            customLists={customLists}
            friends={friends}
            voice={voice}
            sendWs={sendWs}
            onClearCardSecret={() => {
              setCardSecret(null);
              setAbilityFeedback(null);
            }}
            onNotifyLocal={notifyLocal}
          />
        </main>
      ) : (
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-8 space-y-8">
          {/* Compact Player Strip + Secondary Section Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-2xl bg-[#100E18] border border-white/10">
            <div className="flex items-center gap-3">
              <PlayerAvatar displayName={user.displayName} equipped={user.equipped} size="md" />
              <div>
                <p className="font-extrabold text-base text-white">{user.displayName}</p>
                <p className="text-xs text-zinc-400">
                  المستوى {user.level} · {user.rankTier} ({user.mmr} MMR) ·{' '}
                  <span className="text-amber-300 font-bold">{user.coins} عملة</span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {[
                { id: 'PROFILE', label: 'الملف الشخصي', icon: User },
                { id: 'CHALLENGES', label: 'التحديات اليومية', icon: CalendarCheck },
                { id: 'HISTORY', label: 'سجل المباريات', icon: History },
                { id: 'SETTINGS', label: 'الإعدادات', icon: Settings },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSection(item.id as NavSection)}
                    className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                      section === item.id
                        ? 'bg-violet-700 text-white'
                        : 'bg-white/5 hover:bg-white/10 text-zinc-200'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{item.label}</span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  voice.cleanupAllMedia();
                  setAuthToken(null);
                  setToken(null);
                  setUser(null);
                }}
                className="px-3 py-2 rounded-xl bg-rose-950/50 hover:bg-rose-900/70 text-rose-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>خروج</span>
              </button>
            </div>
          </div>

          {/* Mobile Quick Nav Row */}
          <div className="flex md:hidden gap-2 overflow-x-auto pb-1">
            {[
              { id: 'HOME', label: 'الرئيسية' },
              { id: 'FRIENDS', label: 'الأصدقاء' },
              { id: 'SHOP', label: 'المتجر' },
              { id: 'RANKING', label: 'التصنيف' },
              { id: 'WORDS', label: 'الكلمات' },
            ].map((nav) => (
              <button
                key={nav.id}
                type="button"
                onClick={() => setSection(nav.id as NavSection)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                  section === nav.id
                    ? 'bg-violet-700 text-white'
                    : 'bg-[#100E18] border border-white/10 text-zinc-300'
                }`}
              >
                {nav.label}
              </button>
            ))}
          </div>

          {section === 'HOME' && (
            <div className="space-y-8">
              {/* Hero Entrance + Play / Create / Join */}
              <div className="grid lg:grid-cols-12 gap-6 items-stretch">
                <motion.div
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45 }}
                  className="lg:col-span-7 relative overflow-hidden rounded-3xl border border-white/10 bg-[#100E18] p-8 flex flex-col justify-between"
                >
                  <img
                    src="/src/assets/images/hero_noir_table_1797094719869.jpg"
                    alt="غرفة التحقيق"
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover opacity-20 pointer-events-none"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0B0912] via-[#0B0912]/80 to-transparent pointer-events-none" />

                  <div className="relative z-10 space-y-4">
                    <div className="flex items-center gap-4">
                      <motion.img
                        initial={{ rotate: -8, scale: 0.9 }}
                        animate={{ rotate: 0, scale: 1 }}
                        transition={{ duration: 0.6 }}
                        src="/src/assets/images/sarabita_emblem_1797094719679.jpg"
                        alt="شعار السرابتة"
                        referrerPolicy="no-referrer"
                        className="w-16 h-16 rounded-2xl object-cover border border-violet-500/40"
                      />
                      <div>
                        <h1 className="text-3xl sm:text-4xl font-black text-white">السرابتة</h1>
                        <p className="font-mono-code text-xs tracking-widest text-rose-400">
                          AL-SARABITA
                        </p>
                      </div>
                    </div>

                    <p className="text-zinc-200 text-base leading-relaxed max-w-xl">
                      انضم الآن إلى طاولة التحقيق. اكتشف الإمبوستر عبر الأسئلة الذكية والمحادثة
                      الصوتية الفورية، أو تسلل بصفتك المخادع وخمن الكلمة السرية!
                    </p>
                  </div>

                  <div className="relative z-10 flex flex-wrap gap-3 pt-6">
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => handlePlayNow(false)}
                      className="px-6 py-3.5 rounded-xl bg-gradient-to-r from-rose-600 to-violet-700 hover:brightness-110 text-white font-extrabold text-sm flex items-center gap-2 cursor-pointer"
                    >
                      <Play className="w-4 h-4" />
                      <span>PLAY NOW — لعب سريع</span>
                    </button>

                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => handlePlayNow(true)}
                      className="px-5 py-3.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 font-bold text-sm flex items-center gap-2 cursor-pointer"
                    >
                      <Trophy className="w-4 h-4" />
                      <span>مباراة تصنيف Ranked</span>
                    </button>
                  </div>
                </motion.div>

                {/* Create Room & Join Room Card */}
                <div className="lg:col-span-5 p-6 rounded-3xl bg-[#100E18] border border-white/10 flex flex-col justify-between gap-6">
                  <div className="space-y-3">
                    <h2 className="text-lg font-extrabold text-white">إنشاء غرفة خاصة</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => handleCreateRoom(false)}
                        className="py-3 px-4 rounded-xl bg-violet-700 hover:bg-violet-600 text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <PlusCircle className="w-4 h-4" />
                        <span>CREATE ROOM (أونلاين)</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => handleCreateRoom(true)}
                        className="py-3 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Users className="w-4 h-4" />
                        <span>غرفة هاتف واحد</span>
                      </button>
                    </div>
                  </div>

                  <div className="pt-5 border-t border-white/10 space-y-3">
                    <h2 className="text-lg font-extrabold text-white">الانضمام برمز الغرفة</h2>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleJoinByCode();
                      }}
                      className="flex gap-2"
                    >
                      <input
                        type="text"
                        dir="ltr"
                        value={joinCodeInput}
                        onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                        placeholder="A7X9Q2"
                        maxLength={8}
                        className="flex-1 px-4 py-3 rounded-xl bg-black/50 border border-white/15 text-white font-mono-code text-center tracking-widest uppercase"
                      />
                      <button
                        type="submit"
                        disabled={busyAction}
                        className="px-5 py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-sm flex items-center gap-1.5 cursor-pointer"
                      >
                        <DoorOpen className="w-4 h-4" />
                        <span>JOIN</span>
                      </button>
                    </form>
                  </div>
                </div>
              </div>

              {/* Open Public Rooms */}
              {publicRooms.length > 0 && (
                <div className="p-6 rounded-3xl bg-[#100E18] border border-white/10 space-y-4">
                  <h3 className="text-lg font-extrabold text-white">غرف عامة متاحة الآن</h3>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {publicRooms.map((pr) => (
                      <div
                        key={pr.code}
                        className="p-4 rounded-2xl bg-black/40 border border-white/10 flex items-center justify-between"
                      >
                        <div>
                          <p className="font-bold text-sm text-white">غرفة {pr.hostName}</p>
                          <p className="text-xs text-zinc-400">
                            {pr.playersCount}/{pr.maxPlayers} لاعبين · {pr.isRanked ? 'تنافسي' : 'ودي'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleJoinByCode(pr.code)}
                          className="px-3.5 py-2 rounded-xl bg-violet-700 hover:bg-violet-600 text-white text-xs font-bold cursor-pointer"
                        >
                          دخول
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Quick Hub Grid covering all Main Screen Modules */}
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  {
                    id: 'FRIENDS',
                    title: 'الأصدقاء (FRIENDS)',
                    desc: 'إضافة أصدقاء، دعوات الغرف، والدردشة الفورية.',
                    icon: Users,
                  },
                  {
                    id: 'SHOP',
                    title: 'المتجر (SHOP)',
                    desc: 'شخصيات، إطارات، ألوان أسماء، وألقاب مميزة.',
                    icon: ShoppingBag,
                  },
                  {
                    id: 'RANKING',
                    title: 'التصنيف (RANKING)',
                    desc: 'ترتيب المواسم الأسبوعي ولوحة أفضل المحققين.',
                    icon: Trophy,
                  },
                  {
                    id: 'CHALLENGES',
                    title: 'التحديات اليومية',
                    desc: 'مهام متجددة يومياً تمنحك عملات وXP إضافية.',
                    icon: CalendarCheck,
                  },
                  {
                    id: 'WORDS',
                    title: 'مكتبة الكلمات',
                    desc: '16 تصنيفاً و4 صعوبات مع إنشاء قوائمك الخاصة.',
                    icon: BookOpen,
                  },
                  {
                    id: 'PROFILE',
                    title: 'الملف الشخصي',
                    desc: 'الإحصائيات الشخصية، الألقاب، والإنجازات.',
                    icon: User,
                  },
                  {
                    id: 'HISTORY',
                    title: 'سجل المباريات',
                    desc: 'تاريخ جولاتك ونتائجك ونقاط التصنيف.',
                    icon: History,
                  },
                  {
                    id: 'SETTINGS',
                    title: 'الإعدادات',
                    desc: 'التحكم بالموسيقى، المؤثرات الصوتية، والاهتزازات.',
                    icon: Settings,
                  },
                ].map((tile) => {
                  const Icon = tile.icon;
                  return (
                    <button
                      key={tile.id}
                      type="button"
                      onClick={() => setSection(tile.id as NavSection)}
                      className="p-5 rounded-2xl bg-[#100E18] hover:bg-[#161323] border border-white/10 hover:border-violet-500/40 text-right transition-all cursor-pointer space-y-2"
                    >
                      <div className="w-10 h-10 rounded-xl bg-violet-950/70 border border-violet-500/30 flex items-center justify-center text-violet-300">
                        <Icon className="w-5 h-5" />
                      </div>
                      <h3 className="font-bold text-base text-white">{tile.title}</h3>
                      <p className="text-xs text-zinc-400 leading-relaxed">{tile.desc}</p>
                    </button>
                  );
                })}
              </div>

              {/* Balance Summary Footer Strip */}
              <div className="p-4 rounded-2xl bg-[#100E18] border border-white/10 flex flex-wrap items-center justify-between gap-4 text-xs text-zinc-400">
                <div className="flex items-center gap-2">
                  <Coins className="w-4 h-4 text-amber-400" />
                  <span>
                    رصيدك الحالي: <strong className="text-amber-300">{user.coins} عملة</strong> ·
                    أكمل الجولات والتحديات اليومية لزيادة رصيدك.
                  </span>
                </div>
                <span>السرابتة — AL-SARABITA</span>
              </div>
            </div>
          )}

          {section === 'FRIENDS' && (
            <FriendsPanel
              currentUserId={user.id}
              currentRoomCode={null}
              incomingDm={incomingDm}
              onNotify={notifyLocal}
            />
          )}

          {(section === 'SHOP' || section === 'PROFILE') && (
            <ShopAndProfile
              mode={section}
              user={user}
              onUserUpdate={setUser}
              onNotify={notifyLocal}
            />
          )}

          {section === 'RANKING' && <RankingPanel />}

          {section === 'CHALLENGES' && (
            <DailyChallengesPanel
              user={user}
              onUserUpdate={setUser}
              onNotify={notifyLocal}
            />
          )}

          {section === 'WORDS' && (
            <WordLibraryPanel
              customLists={customLists}
              onRefreshLists={refreshAuxiliaryData}
              onNotify={notifyLocal}
            />
          )}

          {section === 'HISTORY' && <MatchHistoryPanel />}

          {section === 'SETTINGS' && <SettingsPanel />}
        </main>
      )}
    </div>
  );
}
