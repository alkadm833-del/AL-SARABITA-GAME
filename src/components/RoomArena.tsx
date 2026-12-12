import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  Check,
  Copy,
  Crown,
  Eye,
  Flag,
  Gavel,
  Lock,
  LogOut,
  Mic,
  MicOff,
  Play,
  Plus,
  Send,
  Shield,
  Sparkles,
  UserPlus,
  UserX,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  CustomWordList,
  DifficultyLevel,
  GameMode,
  PublicPlayerSummary,
  RandomEventId,
  RoomPublicState,
  SecretPlayerView,
  SpecialRole,
  UserProfile,
  VoiceMode,
} from '../../shared/types.ts';
import { RANDOM_EVENTS_CATALOG, WORD_CATEGORIES } from '../../shared/wordBank.ts';
import { api } from '../services/api.ts';
import { soundFx } from '../services/soundFx.ts';
import { getNameColorClass, getTitleLabel, PlayerAvatar } from './PlayerAvatar.tsx';
import { SecretCard3D } from './SecretCard3D.tsx';
import type { useWebRTCVoice } from '../hooks/useWebRTCVoice.ts';

interface RoomArenaProps {
  room: RoomPublicState;
  user: UserProfile;
  cardSecret: SecretPlayerView | null;
  abilityFeedback: string | null;
  reconnecting: boolean;
  customLists: CustomWordList[];
  friends: PublicPlayerSummary[];
  voice: ReturnType<typeof useWebRTCVoice>;
  sendWs: (payload: Record<string, unknown>) => void;
  onClearCardSecret: () => void;
  onNotifyLocal: (title: string, message: string) => void;
}

const QUICK_PHRASES = [
  'أين كنت؟',
  'أجب بصراحة!',
  'كلامك مقنع',
  'أنا أشك فيك!',
  'لدي دليل قوي',
  'صوّتوا بحذر',
];

const QUICK_EMOJIS = ['🕵️', '🎭', '🔥', '👀', '🤫', '⚖️'];

const ROLE_NAMES: Record<SpecialRole, string> = {
  CREWMATE: 'عضو الفريق',
  IMPOSTER: 'إمبوستر',
  MASTER_IMPOSTER: 'الإمبوستر المحترف',
  DETECTIVE: 'المحقق',
  DOCTOR: 'الطبيب',
  GUARD: 'الحارس',
  TRICKSTER: 'المخادع',
};

const MODE_LABELS: Record<GameMode, { title: string; desc: string }> = {
  CLASSIC: {
    title: 'الوضع الكلاسيكي',
    desc: 'كلمة واحدة لجميع اللاعبين وبطاقة فارغة للإمبوستر.',
  },
  DOUBLE_IMPOSTER: {
    title: 'إمبوستران',
    desc: 'إمبوستران يتعاونان سراً في قناة خفية لخداع البقية.',
  },
  SIMILAR_WORDS: {
    title: 'الكلمات المتشابهة',
    desc: 'يحصل الإمبوستر على كلمة قريبة جداً مثل أسد ونمر.',
  },
};

const VOICE_MODE_LABELS: Record<VoiceMode, string> = {
  FREE_TALK: 'حديث حر (الجميع يتحدث)',
  TURN_TALK: 'التحدث حسب الدور',
  DISCUSSION: 'المايك مفتوح أثناء النقاش فقط',
  SECRET_MEETING: 'قناة سرية للإمبوسترين فقط',
};

export const RoomArena: React.FC<RoomArenaProps> = ({
  room,
  user,
  cardSecret,
  abilityFeedback,
  reconnecting,
  customLists,
  friends,
  voice,
  sendWs,
  onClearCardSecret,
  onNotifyLocal,
}) => {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [localSeatName, setLocalSeatName] = useState('');
  const [chatTab, setChatTab] = useState<'ROOM' | 'IMPOSTER_SECRET' | 'SPECTATOR'>('ROOM');
  const [chatInput, setChatInput] = useState('');
  const [abilityTargetId, setAbilityTargetId] = useState('');
  const [guessWordInput, setGuessWordInput] = useState('');
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [reportTargetId, setReportTargetId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [singlePhoneVotes, setSinglePhoneVotes] = useState<Record<string, string>>({});
  const [singlePhoneVoterIdx, setSinglePhoneVoterIdx] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);

  const prevPhaseRef = useRef(room.phase);
  const lastTickSecRef = useRef<number>(-1);

  const isHost = room.hostId === user.id;
  const selfPlayer = room.players.find((p) => p.id === user.id);
  const activeSecret = cardSecret ?? room.selfSecret;
  const isImposterSelf = Boolean(activeSecret?.isImposter);
  const isSpectatorOrEliminated = Boolean(selfPlayer?.isSpectator || selfPlayer?.eliminated);

  // Countdown timer synced to server phaseEndsAt
  useEffect(() => {
    const update = () => {
      if (!room.phaseEndsAt) {
        setSecondsLeft(0);
        return;
      }
      const rem = Math.max(0, Math.ceil((room.phaseEndsAt - Date.now()) / 1000));
      setSecondsLeft(rem);
      if (
        (room.phase === 'DISCUSSION' || room.phase === 'VOTING' || room.phase === 'WORD_GUESS') &&
        rem > 0 &&
        rem <= 5 &&
        rem !== lastTickSecRef.current
      ) {
        lastTickSecRef.current = rem;
        soundFx.playTick();
      }
    };
    update();
    const id = setInterval(update, 300);
    return () => clearInterval(id);
  }, [room.phaseEndsAt, room.phase]);

  // Phase sound effects
  useEffect(() => {
    if (prevPhaseRef.current === room.phase) return;
    prevPhaseRef.current = room.phase;

    if (room.phase === 'DEALING') {
      onClearCardSecret();
      soundFx.playRoundStart();
    } else if (room.phase === 'READING') {
      setSinglePhoneVotes({});
      setSinglePhoneVoterIdx(0);
    } else if (room.phase === 'REVEAL') {
      soundFx.playReveal();
    } else if (room.phase === 'ROUND_END' && room.roundSummary) {
      const won =
        (room.roundSummary.winnerSide === 'IMPOSTER' && isImposterSelf) ||
        (room.roundSummary.winnerSide === 'CREW' && !isImposterSelf);
      if (won) soundFx.playWin();
      else soundFx.playLose();
    }
  }, [room.phase, room.roundSummary, isImposterSelf, onClearCardSecret]);

  // Reset chat tab if no longer authorized for secret channel
  useEffect(() => {
    if (chatTab === 'IMPOSTER_SECRET' && !isImposterSelf && room.phase !== 'ROUND_END') {
      setChatTab('ROOM');
    }
  }, [chatTab, isImposterSelf, room.phase]);

  const inviteUrl = useMemo(() => {
    return `${window.location.origin}/?room=${room.code}`;
  }, [room.code]);

  const copyRoomCode = () => {
    navigator.clipboard?.writeText(room.code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const copyInviteLink = () => {
    navigator.clipboard?.writeText(inviteUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  };

  const handleSendChat = (e: React.FormEvent, overrideText?: string, emoji?: string) => {
    e.preventDefault();
    const msgText = (overrideText ?? chatInput).trim();
    if (!msgText && !emoji) return;
    sendWs({
      type: 'chat:send',
      code: room.code,
      text: msgText,
      channel: chatTab,
      emoji,
    });
    if (!overrideText) setChatInput('');
  };

  const handleToggleEvent = (evId: RandomEventId) => {
    const exists = room.settings.enabledEvents.includes(evId);
    const next = exists
      ? room.settings.enabledEvents.filter((id) => id !== evId)
      : [...room.settings.enabledEvents, evId];
    sendWs({ type: 'room:settings', code: room.code, settings: { enabledEvents: next } });
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportTargetId || !reportReason.trim()) return;
    try {
      const res = await api.reportPlayer(reportTargetId, reportReason, room.code);
      onNotifyLocal('تم الإبلاغ', res.message);
      setReportTargetId(null);
      setReportReason('');
    } catch (err) {
      onNotifyLocal('خطأ', err instanceof Error ? err.message : 'تعذر إرسال البلاغ');
    }
  };

  const currentTurnSpeakerId = room.turnOrder[room.activeSpeakerIndex];
  const currentTurnSpeaker = room.players.find((p) => p.id === currentTurnSpeakerId);

  const visibleMessages =
    chatTab === 'IMPOSTER_SECRET'
      ? room.secretImposterChat
      : chatTab === 'SPECTATOR'
        ? room.spectatorChat
        : room.roomChat;

  const myReward = room.roundSummary?.rewardsByPlayer?.[user.id];

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
      {/* Room Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-2xl bg-[#100E18] border border-white/10">
        <div className="flex flex-wrap items-center gap-4">
          <div>
            <p className="text-xs text-zinc-400">رمز الغرفة الخاصة</p>
            <div className="flex items-center gap-2 mt-0.5">
              <span className="font-mono-code text-2xl font-bold tracking-widest text-white">
                {room.code}
              </span>
              <button
                type="button"
                onClick={copyRoomCode}
                className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-zinc-300 cursor-pointer"
                title="نسخ الرمز"
              >
                {copiedCode ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="h-8 w-px bg-white/10 hidden sm:block" />

          <div className="text-sm text-zinc-300 flex items-center gap-2">
            <span>{MODE_LABELS[room.settings.mode].title}</span>
            <span aria-hidden="true">·</span>
            <span>{room.players.length} / {room.settings.maxPlayers} لاعبين</span>
            {room.settings.isRanked && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-300 font-semibold">تنافسي Ranked</span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {reconnecting && (
            <span className="text-xs text-amber-300 px-3 py-1.5 rounded-lg bg-amber-950/60 border border-amber-500/30">
              جاري إعادة الاتصال...
            </span>
          )}

          <button
            type="button"
            onClick={copyInviteLink}
            className="px-3.5 py-2 rounded-xl bg-violet-700/30 hover:bg-violet-700/50 border border-violet-500/40 text-violet-100 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedLink ? 'تم نسخ الرابط' : 'نسخ رابط الدعوة'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowInviteModal((v) => !v)}
            className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-100 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>دعوة أصدقاء</span>
          </button>

          <button
            type="button"
            onClick={() => {
              voice.cleanupAllMedia();
              sendWs({ type: 'room:leave', code: room.code });
            }}
            className="px-3.5 py-2 rounded-xl bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/30 text-rose-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>مغادرة الغرفة</span>
          </button>
        </div>
      </div>

      {/* Friend Invite Panel */}
      {showInviteModal && (
        <div className="p-4 rounded-2xl bg-[#131020] border border-violet-500/30 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="font-bold text-sm text-white">دعوة الأصدقاء إلى الغرفة {room.code}</h4>
            <button
              type="button"
              onClick={() => setShowInviteModal(false)}
              className="text-xs text-zinc-400 hover:text-white cursor-pointer"
            >
              إغلاق
            </button>
          </div>
          {friends.length === 0 ? (
            <p className="text-xs text-zinc-400">
              لا يوجد أصدقاء مضافون بعد — يمكنك إضافة أصدقاء من تبويب الأصدقاء أو مشاركة رابط الغرفة مباشرة.
            </p>
          ) : (
            <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-2.5">
              {friends.map((fr) => (
                <div
                  key={fr.id}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-black/40 border border-white/10"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <PlayerAvatar displayName={fr.displayName} equipped={fr.equipped} size="sm" />
                    <div className="truncate">
                      <p className="text-xs font-bold text-white truncate">{fr.displayName}</p>
                      <p className="text-[11px] text-zinc-400">
                        {fr.online ? 'متصل الآن' : 'غير متصل'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await api.inviteFriend(fr.id, room.code);
                        onNotifyLocal('تم الإرسال', `أُرسلت دعوة إلى ${fr.displayName}`);
                      } catch (err) {
                        onNotifyLocal('تنبيه', err instanceof Error ? err.message : 'تعذر الإرسال');
                      }
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-violet-700 hover:bg-violet-600 text-white text-xs font-bold cursor-pointer shrink-0"
                  >
                    دعوة
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Spectator Notice */}
      {isSpectatorOrEliminated && room.phase !== 'LOBBY' && room.phase !== 'ROUND_END' && (
        <div className="p-3.5 rounded-xl bg-zinc-900/90 border border-white/15 flex items-center gap-3 text-sm text-zinc-200">
          <Eye className="w-5 h-5 text-violet-400 shrink-0" />
          <span>
            أنت الآن في <strong>وضع المشاهد (Spectator)</strong> — يمكنك متابعة النقاش والتصويت
            والمشاركة في دردشة المشاهدين دون رؤية الكلمة السرية أو هوية الإمبوستر.
          </span>
        </div>
      )}

      {/* Real WebRTC Voice & Camera Deck (Always accessible in Room!) */}
      <div className="p-4 rounded-2xl bg-[#100E18] border border-white/10 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={voice.toggleMicrophone}
              className={`px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
                voice.micActive && !voice.isMicLockedByGame
                  ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                  : 'bg-white/10 text-zinc-200 hover:bg-white/15'
              }`}
            >
              {voice.micActive && !voice.isMicLockedByGame ? (
                <Mic className="w-4 h-4" />
              ) : (
                <MicOff className="w-4 h-4 text-rose-400" />
              )}
              <span>
                {voice.isMicLockedByGame
                  ? 'المايك مقفل تلقائياً في هذه المرحلة'
                  : voice.micActive
                    ? 'المايك مفتوح (اضغط للكتم)'
                    : 'تشغيل المايك الصوتي'}
              </span>
            </button>

            {room.settings.allowCamera && (
              <button
                type="button"
                onClick={voice.toggleCamera}
                className={`px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
                  voice.camActive
                    ? 'bg-violet-600 text-white hover:bg-violet-500'
                    : 'bg-white/10 text-zinc-200 hover:bg-white/15'
                }`}
              >
                {voice.camActive ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
                <span>{voice.camActive ? 'إيقاف الكاميرا' : 'مشاركة الكاميرا (اختياري)'}</span>
              </button>
            )}

            {/* Animated Live Audio Waveform */}
            <div className="flex items-end gap-1 h-7 px-3 rounded-lg bg-black/40 border border-white/5">
              {voice.waveformLevels.map((lvl, idx) => (
                <span
                  key={idx}
                  style={{
                    height: `${voice.micActive && !voice.isMicLockedByGame ? lvl : 18}%`,
                  }}
                  className={`w-1 rounded-full transition-all duration-150 ${
                    voice.isSelfSpeaking ? 'bg-emerald-400' : 'bg-violet-500/50'
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-xs text-zinc-400">{VOICE_MODE_LABELS[room.settings.voiceMode]}</span>
            <div className="flex items-center gap-2">
              <Volume2 className="w-4 h-4 text-zinc-400" />
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={voice.masterOutputVolume}
                onChange={(e) => voice.setMasterOutputVolume(Number(e.target.value))}
                aria-label="مستوى صوت اللاعبين"
                className="w-24 accent-violet-500"
              />
            </div>
          </div>
        </div>

        {voice.inSecretMeeting && (
          <div className="p-2.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
            <Lock className="w-4 h-4 shrink-0" />
            <span>
              أنت الآن في <strong>قناة الاجتماع السري للإمبوسترين</strong> — اللاعبون العاديون لا
              يستطيعون سماعكم أو الدخول إلى هذه القناة.
            </span>
          </div>
        )}

        {voice.voiceError && (
          <p className="text-xs text-rose-300">{voice.voiceError}</p>
        )}
      </div>

      {/* Main Split Workspace: Arena Stage (Left 8 cols) + Players & Live Chat (Right 4 cols) */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-6">
          {/* =========================================
              PHASE 1: LOBBY
          ========================================= */}
          {room.phase === 'LOBBY' && (
            <div className="space-y-6">
              <div className="p-6 rounded-3xl bg-[#100E18] border border-white/10 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-2xl font-black text-white">إعدادات الغرفة والجولة</h2>
                    <p className="text-sm text-zinc-400 mt-0.5">
                      {isHost
                        ? 'خصص القواعد والأدوار والأحداث ثم ابدأ عندما ينضم 3 إلى 7 لاعبين.'
                        : 'يقوم قائد الغرفة بتجهيز قواعد الجولة الآن.'}
                    </p>
                  </div>

                  {isHost && (
                    <button
                      type="button"
                      disabled={room.players.length < 3}
                      onClick={() => sendWs({ type: 'game:start', code: room.code })}
                      className="px-6 py-3 rounded-xl bg-gradient-to-r from-rose-600 to-violet-700 hover:brightness-110 text-white font-extrabold text-sm flex items-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                    >
                      <Play className="w-4 h-4" />
                      <span>
                        {room.players.length < 3
                          ? `بانتظار اللاعبين (${room.players.length}/3)`
                          : 'بدء الجولة الآن'}
                      </span>
                    </button>
                  )}
                </div>

                {/* Game Mode Cards */}
                <div className="grid sm:grid-cols-3 gap-3">
                  {(['CLASSIC', 'DOUBLE_IMPOSTER', 'SIMILAR_WORDS'] as GameMode[]).map((m) => {
                    const active = room.settings.mode === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        disabled={!isHost}
                        onClick={() =>
                          sendWs({
                            type: 'room:settings',
                            code: room.code,
                            settings: { mode: m },
                          })
                        }
                        className={`p-4 rounded-2xl border text-right transition-all ${
                          active
                            ? 'bg-violet-950/60 border-violet-500 text-white'
                            : 'bg-black/30 border-white/10 text-zinc-300 hover:border-white/25'
                        } ${isHost ? 'cursor-pointer' : 'cursor-default'}`}
                      >
                        <p className="font-bold text-sm mb-1">{MODE_LABELS[m].title}</p>
                        <p className="text-xs text-zinc-400 leading-relaxed">{MODE_LABELS[m].desc}</p>
                      </button>
                    );
                  })}
                </div>

                {/* Settings Grid */}
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-zinc-400 mb-1.5">
                      تصنيف الكلمات
                    </label>
                    <select
                      disabled={!isHost}
                      value={room.settings.category}
                      onChange={(e) =>
                        sendWs({
                          type: 'room:settings',
                          code: room.code,
                          settings: { category: e.target.value },
                        })
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-white/15 text-sm text-white"
                    >
                      <option value="الكل">جميع الفئات (عشوائي)</option>
                      {WORD_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-zinc-400 mb-1.5">
                      مستوى الصعوبة
                    </label>
                    <select
                      disabled={!isHost}
                      value={room.settings.difficulty}
                      onChange={(e) =>
                        sendWs({
                          type: 'room:settings',
                          code: room.code,
                          settings: {
                            difficulty: e.target.value as DifficultyLevel | 'ALL',
                          },
                        })
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-white/15 text-sm text-white"
                    >
                      <option value="ALL">جميع المستويات</option>
                      <option value="EASY">سهل (EASY)</option>
                      <option value="MEDIUM">متوسط (MEDIUM)</option>
                      <option value="HARD">صعب (HARD)</option>
                      <option value="EXPERT">خبير (EXPERT)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-zinc-400 mb-1.5">
                      وضع الصوت والمحادثة
                    </label>
                    <select
                      disabled={!isHost}
                      value={room.settings.voiceMode}
                      onChange={(e) =>
                        sendWs({
                          type: 'room:settings',
                          code: room.code,
                          settings: { voiceMode: e.target.value as VoiceMode },
                        })
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-white/15 text-sm text-white"
                    >
                      <option value="DISCUSSION">المايك أثناء النقاش فقط</option>
                      <option value="FREE_TALK">حديث حر (FREE TALK)</option>
                      <option value="TURN_TALK">التحدث حسب الدور (TURN TALK)</option>
                      <option value="SECRET_MEETING">اجتماع الإمبوستر السري</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-zinc-400 mb-1.5">
                      قائمة كلمات مخصصة (اختياري)
                    </label>
                    <select
                      disabled={!isHost}
                      value={room.settings.customListId ?? ''}
                      onChange={(e) =>
                        sendWs({
                          type: 'room:settings',
                          code: room.code,
                          settings: { customListId: e.target.value || null },
                        })
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-white/15 text-sm text-white"
                    >
                      <option value="">مكتبة اللعبة الرسمية (+320 كلمة)</option>
                      {customLists.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name} ({l.words.length} كلمة)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-zinc-400 mb-1.5">
                      عدد الإمبوستر ({room.settings.imposterCount})
                    </label>
                    <div className="flex gap-2">
                      {[1, 2].map((cnt) => (
                        <button
                          key={cnt}
                          type="button"
                          disabled={!isHost}
                          onClick={() =>
                            sendWs({
                              type: 'room:settings',
                              code: room.code,
                              settings: { imposterCount: cnt },
                            })
                          }
                          className={`flex-1 py-2 rounded-xl border text-sm font-bold cursor-pointer ${
                            room.settings.imposterCount === cnt
                              ? 'bg-rose-700 border-rose-500 text-white'
                              : 'bg-black/40 border-white/10 text-zinc-300'
                          }`}
                        >
                          {cnt === 1 ? 'إمبوستر واحد' : 'إمبوستران'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-zinc-400 mb-1.5">
                      مدة النقاش ({room.settings.discussionSeconds} ثانية)
                    </label>
                    <input
                      type="range"
                      disabled={!isHost}
                      min={45}
                      max={240}
                      step={15}
                      value={room.settings.discussionSeconds}
                      onChange={(e) =>
                        sendWs({
                          type: 'room:settings',
                          code: room.code,
                          settings: { discussionSeconds: Number(e.target.value) },
                        })
                      }
                      className="w-full accent-violet-500 mt-2"
                    />
                  </div>
                </div>

                {/* Feature Toggles */}
                <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-3 pt-2 border-t border-white/10">
                  {[
                    {
                      key: 'enableSpecialRoles',
                      label: 'تفعيل الأدوار الخاصة (المحقق، الطبيب، الحارس...)',
                    },
                    {
                      key: 'enableRandomEvents',
                      label: 'تفعيل الأحداث العشوائية المفاجئة',
                    },
                    {
                      key: 'singlePhoneMode',
                      label: 'وضع اللعب على هاتف واحد (تمرير الهاتف)',
                    },
                    {
                      key: 'allowCamera',
                      label: 'السماح بمشاركة الكاميرا (بموافقة اللاعب)',
                    },
                    {
                      key: 'isRanked',
                      label: 'مباراة تصنيف تنافسية (Ranked MMR)',
                    },
                    {
                      key: 'isPrivate',
                      label: 'غرفة خاصة (الانضمام بالرمز فقط)',
                    },
                  ].map((item) => {
                    const checked = Boolean(
                      room.settings[item.key as keyof typeof room.settings],
                    );
                    return (
                      <label
                        key={item.key}
                        className="flex items-center gap-2.5 p-3 rounded-xl bg-black/30 border border-white/10 text-xs text-zinc-200 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          disabled={!isHost}
                          checked={checked}
                          onChange={(e) =>
                            sendWs({
                              type: 'room:settings',
                              code: room.code,
                              settings: { [item.key]: e.target.checked },
                            })
                          }
                          className="accent-rose-600 w-4 h-4 shrink-0"
                        />
                        <span>{item.label}</span>
                      </label>
                    );
                  })}
                </div>

                {/* Random Events Customization */}
                {room.settings.enableRandomEvents && (
                  <div className="p-4 rounded-2xl bg-black/30 border border-white/10 space-y-3">
                    <p className="text-xs font-bold text-violet-300">
                      الأحداث العشوائية المفعلة ({room.settings.enabledEvents.length}/8)
                    </p>
                    <div className="grid sm:grid-cols-2 md:grid-cols-4 gap-2">
                      {RANDOM_EVENTS_CATALOG.map((ev) => {
                        const enabled = room.settings.enabledEvents.includes(ev.id);
                        return (
                          <button
                            key={ev.id}
                            type="button"
                            disabled={!isHost}
                            onClick={() => handleToggleEvent(ev.id)}
                            className={`p-2.5 rounded-xl border text-right text-xs transition-colors ${
                              enabled
                                ? 'bg-violet-950/60 border-violet-500/50 text-white'
                                : 'bg-black/40 border-white/10 text-zinc-500'
                            } ${isHost ? 'cursor-pointer' : ''}`}
                          >
                            {ev.title}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Single Phone Local Seats Builder */}
                {room.settings.singlePhoneMode && isHost && (
                  <div className="p-4 rounded-2xl bg-violet-950/25 border border-violet-500/30 space-y-3">
                    <p className="text-sm font-bold text-white">
                      إضافة لاعبين للعب على نفس الهاتف (3 – 7 لاعبين)
                    </p>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={localSeatName}
                        onChange={(e) => setLocalSeatName(e.target.value)}
                        placeholder="اسم اللاعب (مثال: خالد)"
                        maxLength={20}
                        className="flex-1 px-3.5 py-2.5 rounded-xl bg-black/50 border border-white/15 text-sm text-white"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!localSeatName.trim()) return;
                          sendWs({
                            type: 'room:add_local_seat',
                            code: room.code,
                            name: localSeatName.trim(),
                          });
                          setLocalSeatName('');
                        }}
                        className="px-4 py-2.5 rounded-xl bg-violet-700 hover:bg-violet-600 text-white font-bold text-sm flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>إضافة</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* =========================================
              PHASE 2: DEALING
          ========================================= */}
          {room.phase === 'DEALING' && (
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              className="p-12 rounded-3xl bg-[#100E18] border border-violet-500/30 text-center space-y-5"
            >
              <motion.img
                animate={{ rotateY: [0, 180, 360] }}
                transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                src="/src/assets/images/card_back_obsidian_1797094719396.jpg"
                alt="توزيع البطاقات"
                referrerPolicy="no-referrer"
                className="w-36 h-48 mx-auto rounded-2xl object-cover border border-rose-500/40 shadow-2xl"
              />
              <h2 className="text-3xl font-black text-white">جاري توزيع البطاقات السرية...</h2>
              <p className="text-sm text-zinc-400">
                يتم الآن تعيين الكلمة السرية والأدوار على الخادم بأمان تام.
              </p>
            </motion.div>
          )}

          {/* =========================================
              PHASE 3: READING SECRET CARD
          ========================================= */}
          {room.phase === 'READING' && (
            <div className="p-6 rounded-3xl bg-[#100E18] border border-white/10 space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-xl font-extrabold text-white">مرحلة قراءة الكلمة السرية</h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    افتح بطاقتك مرة واحدة ثم أخفها قبل انتهاء المؤقت.
                  </p>
                </div>
                <span className="font-mono-code text-xl font-bold text-rose-400 tabular-nums">
                  {secondsLeft}s
                </span>
              </div>

              {isSpectatorOrEliminated ? (
                <div className="p-8 rounded-2xl bg-black/40 border border-white/10 text-center text-sm text-zinc-300">
                  ينظر اللاعبون الآن إلى بطاقاتهم السرية. ستبدأ مرحلة النقاش بعد لحظات.
                </div>
              ) : (
                <SecretCard3D
                  secret={activeSecret}
                  alreadyViewed={Boolean(selfPlayer?.hasViewedCard)}
                  cardSkinId={user.equipped.cardSkinId}
                  singlePhoneMode={room.settings.singlePhoneMode}
                  currentPlayerName={
                    room.players[room.singlePhoneCursorIndex]?.displayName ?? ''
                  }
                  onRequestView={() => sendWs({ type: 'card:view', code: room.code })}
                  onConfirmHide={() => {
                    onClearCardSecret();
                    sendWs({ type: 'card:confirm', code: room.code });
                  }}
                />
              )}
            </div>
          )}

          {/* =========================================
              PHASE 4: DISCUSSION & RANDOM EVENTS & ABILITIES
          ========================================= */}
          {room.phase === 'DISCUSSION' && (
            <div className="p-6 rounded-3xl bg-[#100E18] border border-white/10 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-2xl font-black text-white">مرحلة الأسئلة والنقاش</h2>
                  <p className="text-sm text-zinc-400 mt-0.5">
                    اطرح أسئلة ذكية تكشف الإمبوستر دون أن تفضح الكلمة السرية مباشرة!
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <div className="px-4 py-2 rounded-xl bg-black/50 border border-white/15 font-mono-code text-2xl font-bold text-rose-400 tabular-nums">
                    {secondsLeft}s
                  </div>
                  {isHost && (
                    <button
                      type="button"
                      onClick={() => sendWs({ type: 'game:start_voting', code: room.code })}
                      className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs cursor-pointer whitespace-nowrap"
                    >
                      بدء التصويت الآن
                    </button>
                  )}
                </div>
              </div>

              {/* Active Random Event Banner */}
              {room.activeEvent && (
                <div className="p-4 rounded-2xl bg-gradient-to-l from-rose-950/70 to-violet-950/70 border border-rose-500/40 flex items-start gap-3">
                  <Sparkles className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold text-sm text-white">
                      حدث مفاجئ: {room.activeEvent.title}
                    </p>
                    <p className="text-xs text-zinc-200 mt-1">{room.activeEvent.description}</p>
                  </div>
                </div>
              )}

              {/* Forced Question Spotlight */}
              {room.forcedQuestionPair && (
                <div className="p-3.5 rounded-xl bg-amber-950/40 border border-amber-500/40 text-xs text-amber-200">
                  سؤال إجباري الآن: على{' '}
                  <strong>
                    {room.players.find((p) => p.id === room.forcedQuestionPair?.askerId)?.displayName}
                  </strong>{' '}
                  طرح سؤال مباشر على{' '}
                  <strong>
                    {room.players.find((p) => p.id === room.forcedQuestionPair?.targetId)?.displayName}
                  </strong>
                  !
                </div>
              )}

              {/* Turn Talk Spotlight */}
              {currentTurnSpeaker && (
                <div className="p-4 rounded-2xl bg-black/40 border border-white/10 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <PlayerAvatar
                      displayName={currentTurnSpeaker.displayName}
                      equipped={currentTurnSpeaker.equipped}
                      size="sm"
                      isSpeaking={currentTurnSpeaker.isSpeaking}
                    />
                    <div>
                      <p className="text-xs text-zinc-400">الدور الحالي في الحديث</p>
                      <p className="font-bold text-sm text-white">{currentTurnSpeaker.displayName}</p>
                    </div>
                  </div>
                  {(isHost || currentTurnSpeaker.id === user.id) && (
                    <button
                      type="button"
                      onClick={() => sendWs({ type: 'game:advance_turn', code: room.code })}
                      className="px-3.5 py-2 rounded-xl bg-violet-700 hover:bg-violet-600 text-white text-xs font-bold cursor-pointer"
                    >
                      تمرير الدور للتالي
                    </button>
                  )}
                </div>
              )}

              {/* Self Secret Reminder Summary (no word if eliminated/imposter) */}
              {activeSecret && !isSpectatorOrEliminated && (
                <div className="p-4 rounded-2xl bg-black/35 border border-white/10 flex flex-wrap items-center justify-between gap-3 text-sm">
                  <div>
                    <span className="text-zinc-400">دورك: </span>
                    <strong className={activeSecret.isImposter ? 'text-rose-400' : 'text-violet-300'}>
                      {ROLE_NAMES[activeSecret.role]}
                    </strong>
                    <span className="mx-2 text-zinc-600">·</span>
                    <span className="text-zinc-400">الفئة: </span>
                    <strong className="text-white">{activeSecret.categoryLabel}</strong>
                  </div>
                  {activeSecret.secretWord ? (
                    <div className="text-white">
                      كلمتك السرية: <strong className="text-emerald-300">{activeSecret.secretWord}</strong>
                    </div>
                  ) : (
                    <div className="text-rose-300 font-bold">مهمتك: اكتشف الكلمة وتخفّ!</div>
                  )}
                </div>
              )}

              {/* Special Role Ability Box */}
              {room.settings.enableSpecialRoles &&
                activeSecret &&
                !isSpectatorOrEliminated &&
                activeSecret.role !== 'CREWMATE' &&
                activeSecret.role !== 'IMPOSTER' && (
                  <div className="p-4 rounded-2xl bg-violet-950/30 border border-violet-500/30 space-y-3">
                    <div className="flex items-center justify-between">
                      <p className="font-bold text-sm text-violet-200 flex items-center gap-2">
                        <Shield className="w-4 h-4" />
                        <span>قدرة {ROLE_NAMES[activeSecret.role]} الخاصة</span>
                      </p>
                      <span className="text-xs text-zinc-400">
                        {activeSecret.abilityUsed ? 'مستخدمة' : 'متاحة مرة واحدة'}
                      </span>
                    </div>

                    {(activeSecret.abilityResult || abilityFeedback) && (
                      <div className="p-3 rounded-xl bg-black/50 border border-violet-400/30 text-xs text-amber-200">
                        {abilityFeedback ?? activeSecret.abilityResult}
                      </div>
                    )}

                    {!activeSecret.abilityUsed && (
                      <div className="flex flex-wrap gap-2">
                        <select
                          value={abilityTargetId}
                          onChange={(e) => setAbilityTargetId(e.target.value)}
                          className="flex-1 min-w-[180px] px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white"
                        >
                          <option value="">اختر لاعباً لتطبيق القدرة...</option>
                          {room.players
                            .filter(
                              (p) =>
                                !p.isSpectator &&
                                !p.eliminated &&
                                (activeSecret.role === 'DOCTOR' ||
                                  activeSecret.role === 'GUARD' ||
                                  p.id !== user.id),
                            )
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.displayName}
                              </option>
                            ))}
                        </select>
                        <button
                          type="button"
                          disabled={!abilityTargetId}
                          onClick={() => {
                            sendWs({
                              type: 'game:use_ability',
                              code: room.code,
                              targetId: abilityTargetId,
                            });
                          }}
                          className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold cursor-pointer disabled:opacity-40"
                        >
                          تفعيل القدرة سراً
                        </button>
                      </div>
                    )}
                  </div>
                )}
            </div>
          )}

          {/* =========================================
              PHASE 5: SECRET VOTING
          ========================================= */}
          {room.phase === 'VOTING' && (
            <div className="p-6 rounded-3xl bg-[#100E18] border border-rose-500/30 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-2xl font-black text-white flex items-center gap-2">
                    <Gavel className="w-6 h-6 text-rose-400" />
                    <span>
                      {room.isRunoff ? 'جولة تصويت حاسمة (فض التعادل)' : 'التصويت السري'}
                    </span>
                  </h2>
                  <p className="text-xs text-zinc-400 mt-1">
                    لا يمكن التصويت للنفس أو تغيير الصوت بعد الإرسال.
                  </p>
                </div>
                <span className="font-mono-code text-2xl font-bold text-rose-400 tabular-nums">
                  {secondsLeft}s
                </span>
              </div>

              {room.settings.singlePhoneMode && isHost ? (
                (() => {
                  const activeVoters = room.players.filter((p) => !p.isSpectator && !p.eliminated);
                  const currentVoter = activeVoters[singlePhoneVoterIdx];
                  if (!currentVoter) {
                    return (
                      <button
                        type="button"
                        onClick={() =>
                          sendWs({
                            type: 'game:vote_single_phone',
                            code: room.code,
                            votes: singlePhoneVotes,
                          })
                        }
                        className="w-full py-3.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold cursor-pointer"
                      >
                        اعتماد جميع الأصوات وكشف النتيجة
                      </button>
                    );
                  }
                  const candidates = activeVoters.filter(
                    (c) =>
                      c.id !== currentVoter.id &&
                      (!room.isRunoff || room.runoffCandidates.includes(c.id)),
                  );
                  return (
                    <div className="space-y-4">
                      <p className="text-sm font-bold text-amber-200">
                        دور التصويت السري للاعب: <span className="text-white">{currentVoter.displayName}</span>
                      </p>
                      <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-3">
                        {candidates.map((cand) => (
                          <button
                            key={cand.id}
                            type="button"
                            onClick={() => {
                              soundFx.playVote();
                              const updated = {
                                ...singlePhoneVotes,
                                [currentVoter.id]: cand.id,
                              };
                              setSinglePhoneVotes(updated);
                              if (singlePhoneVoterIdx + 1 >= activeVoters.length) {
                                sendWs({
                                  type: 'game:vote_single_phone',
                                  code: room.code,
                                  votes: updated,
                                });
                              } else {
                                setSinglePhoneVoterIdx((idx) => idx + 1);
                              }
                            }}
                            className="p-4 rounded-2xl bg-black/50 hover:bg-rose-950/60 border border-white/15 hover:border-rose-500/50 flex items-center gap-3 cursor-pointer transition-all"
                          >
                            <PlayerAvatar
                              displayName={cand.displayName}
                              equipped={cand.equipped}
                              size="md"
                            />
                            <span className="font-bold text-sm text-white">{cand.displayName}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })()
              ) : isSpectatorOrEliminated ? (
                <p className="text-sm text-zinc-400">
                  المشاهدون لا يشاركون في التصويت — بانتظار قرار اللاعبين...
                </p>
              ) : selfPlayer?.hasVoted ? (
                <div className="p-6 rounded-2xl bg-black/40 border border-white/10 text-center space-y-2">
                  <p className="font-bold text-white">تم تسجيل صوتك السري بنجاح</p>
                  <p className="text-xs text-zinc-400">
                    بانتظار بقية اللاعبين لإكمال التصويت...
                  </p>
                </div>
              ) : (
                <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {room.players
                    .filter(
                      (p) =>
                        !p.isSpectator &&
                        !p.eliminated &&
                        p.id !== user.id &&
                        (!room.isRunoff || room.runoffCandidates.includes(p.id)),
                    )
                    .map((cand) => (
                      <button
                        key={cand.id}
                        type="button"
                        onClick={() => {
                          soundFx.playVote();
                          sendWs({
                            type: 'game:vote',
                            code: room.code,
                            targetId: cand.id,
                          });
                        }}
                        className="p-4 rounded-2xl bg-black/45 hover:bg-rose-950/60 border border-white/15 hover:border-rose-500 flex items-center gap-3 text-right cursor-pointer transition-all"
                      >
                        <PlayerAvatar
                          displayName={cand.displayName}
                          equipped={cand.equipped}
                          size="md"
                        />
                        <div>
                          <p className="font-bold text-sm text-white">{cand.displayName}</p>
                          <p className="text-xs text-zinc-400">اضغط للتصويت ضدّه</p>
                        </div>
                      </button>
                    ))}
                </div>
              )}
            </div>
          )}

          {/* =========================================
              PHASE 6: DRAMATIC REVEAL
          ========================================= */}
          {room.phase === 'REVEAL' && room.voteSummary && (
            <motion.div
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              className="p-8 rounded-3xl bg-gradient-to-b from-rose-950/60 to-[#100E18] border border-rose-500/40 text-center space-y-5"
            >
              <h2 className="text-3xl font-black text-white">نتيجة التصويت السري</h2>
              {room.voteSummary.eliminatedId ? (
                (() => {
                  const victim = room.players.find(
                    (p) => p.id === room.voteSummary?.eliminatedId,
                  );
                  const isImp =
                    victim?.roleRevealed === 'IMPOSTER' ||
                    victim?.roleRevealed === 'MASTER_IMPOSTER';
                  return (
                    <div className="space-y-3">
                      {victim && (
                        <div className="flex flex-col items-center gap-2">
                          <PlayerAvatar
                            displayName={victim.displayName}
                            equipped={victim.equipped}
                            size="xl"
                          />
                          <p className="text-2xl font-black text-white">{victim.displayName}</p>
                        </div>
                      )}
                      <p
                        className={`text-lg font-extrabold ${
                          isImp ? 'text-emerald-300' : 'text-rose-300'
                        }`}
                      >
                        {isImp
                          ? 'تم كشفه! لقد كان الإمبوستر!'
                          : 'خطأ في التحقيق! لم يكن الإمبوستر.'}
                      </p>
                    </div>
                  );
                })()
              ) : (
                <p className="text-lg font-bold text-amber-200">
                  لم يُطرد أي لاعب في هذه الجولة (تعادل أو حماية الطبيب)!
                </p>
              )}

              {/* Vote Tallies Breakdown */}
              <div className="max-w-md mx-auto grid grid-cols-2 gap-2 text-xs pt-3">
                {Object.entries(room.voteSummary.tallies).map(([pid, count]) => {
                  const pl = room.players.find((p) => p.id === pid);
                  return (
                    <div
                      key={pid}
                      className="flex items-center justify-between p-2.5 rounded-xl bg-black/40 border border-white/10"
                    >
                      <span className="text-zinc-200">{pl?.displayName ?? 'لاعب'}</span>
                      <span className="font-mono-code font-bold text-rose-400">{count} أصوات</span>
                    </div>
                  );
                })}
              </div>
            </motion.div>
          )}

          {/* =========================================
              PHASE 7: IMPOSTER LAST CHANCE WORD GUESS
          ========================================= */}
          {room.phase === 'WORD_GUESS' && (
            <div className="p-8 rounded-3xl bg-[#110D1B] border border-amber-500/40 text-center space-y-5">
              <div className="flex items-center justify-center gap-3">
                <AlertTriangle className="w-7 h-7 text-amber-400" />
                <h2 className="text-2xl font-black text-white">الفرصة الأخيرة للإمبوستر!</h2>
              </div>
              <p className="text-sm text-zinc-300">
                انكشف الإمبوستر، لكن إن خمن الكلمة السرية الصحيحة خلال{' '}
                <strong className="font-mono-code text-amber-300">{secondsLeft}s</strong> يخطف الفوز!
              </p>

              {isImposterSelf || (room.settings.singlePhoneMode && isHost) ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!guessWordInput.trim()) return;
                    sendWs({
                      type: 'game:guess_word',
                      code: room.code,
                      guess: guessWordInput.trim(),
                    });
                  }}
                  className="max-w-md mx-auto flex gap-2"
                >
                  <input
                    type="text"
                    value={guessWordInput}
                    onChange={(e) => setGuessWordInput(e.target.value)}
                    placeholder="اكتب الكلمة السرية هنا..."
                    className="flex-1 px-4 py-3 rounded-xl bg-black/60 border border-amber-500/40 text-white"
                  />
                  <button
                    type="submit"
                    className="px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-extrabold cursor-pointer"
                  >
                    تخمين
                  </button>
                </form>
              ) : (
                <p className="text-xs text-zinc-400">
                  بانتظار الإمبوستر لكتابة تخمينه النهائي...
                </p>
              )}
            </div>
          )}

          {/* =========================================
              PHASE 8–10: ROUND END & POINTS DISTRIBUTION
          ========================================= */}
          {room.phase === 'ROUND_END' && room.roundSummary && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              className={`p-8 rounded-3xl border space-y-6 ${
                room.roundSummary.winnerSide === 'CREW'
                  ? 'bg-gradient-to-b from-violet-950/60 to-[#100E18] border-violet-500/40'
                  : 'bg-gradient-to-b from-rose-950/60 to-[#100E18] border-rose-500/40'
              }`}
            >
              <div className="text-center space-y-2">
                <p className="text-xs tracking-widest text-zinc-300 font-mono-code">ROUND COMPLETE</p>
                <h2 className="text-3xl font-black text-white">
                  {room.roundSummary.winnerSide === 'CREW'
                    ? 'انتصر المحققون والفريق!'
                    : 'انتصر الإمبوستر بالخداع!'}
                </h2>
                <p className="text-sm text-zinc-200">{room.roundSummary.reason}</p>
                <div className="inline-block mt-3 px-6 py-3 rounded-2xl bg-black/50 border border-white/15">
                  <span className="text-xs text-zinc-400 ml-2">الكلمة السرية كانت:</span>
                  <strong className="text-xl text-emerald-300">
                    {room.roundSummary.secretWord}
                  </strong>
                </div>
              </div>

              {myReward && (
                <div className="grid grid-cols-3 gap-3 text-center p-4 rounded-2xl bg-black/40 border border-white/10">
                  <div>
                    <p className="text-xs text-zinc-400">الخبرة المكتسبة</p>
                    <p className="text-xl font-black text-violet-300 tabular-nums">+{myReward.xp} XP</p>
                  </div>
                  <div>
                    <p className="text-xs text-zinc-400">العملات</p>
                    <p className="text-xl font-black text-amber-300 tabular-nums">+{myReward.coins}</p>
                  </div>
                  <div>
                    <p className="text-xs text-zinc-400">نقاط التصنيف</p>
                    <p className="text-xl font-black text-white tabular-nums">
                      {myReward.mmrDelta >= 0 ? `+${myReward.mmrDelta}` : myReward.mmrDelta}
                    </p>
                  </div>
                </div>
              )}

              {/* Revealed Player Roles */}
              <div className="grid sm:grid-cols-2 gap-2.5">
                {room.players.map((p) => {
                  const isImp = room.roundSummary?.imposterIds.includes(p.id);
                  return (
                    <div
                      key={p.id}
                      className={`p-3 rounded-xl border flex items-center justify-between ${
                        isImp
                          ? 'bg-rose-950/40 border-rose-500/40'
                          : 'bg-black/40 border-white/10'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <PlayerAvatar
                          displayName={p.displayName}
                          equipped={p.equipped}
                          size="sm"
                        />
                        <span className="font-bold text-sm text-white">{p.displayName}</span>
                      </div>
                      <span
                        className={`text-xs font-bold ${
                          isImp ? 'text-rose-300' : 'text-violet-300'
                        }`}
                      >
                        {p.roleRevealed ? ROLE_NAMES[p.roleRevealed] : 'عضو'}
                      </span>
                    </div>
                  );
                })}
              </div>

              {isHost && (
                <div className="flex flex-wrap gap-3 justify-center pt-2">
                  <button
                    type="button"
                    onClick={() => sendWs({ type: 'game:start', code: room.code })}
                    className="px-6 py-3 rounded-xl bg-gradient-to-r from-rose-600 to-violet-700 text-white font-extrabold text-sm cursor-pointer"
                  >
                    بدء جولة جديدة مباشرة
                  </button>
                  <button
                    type="button"
                    onClick={() => sendWs({ type: 'game:next_round_lobby', code: room.code })}
                    className="px-6 py-3 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold text-sm cursor-pointer"
                  >
                    تعديل الإعدادات في الغرفة
                  </button>
                </div>
              )}
            </motion.div>
          )}

          {/* Live Camera Grid (when any local or remote video is enabled) */}
          {(voice.localVideoStream || Object.keys(voice.remoteVideoStreams).length > 0) && (
            <div className="p-4 rounded-2xl bg-[#100E18] border border-white/10 space-y-3">
              <p className="text-xs font-bold text-zinc-300">بث الكاميرا المباشر</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {voice.localVideoStream && selfPlayer && (
                  <div className="space-y-1.5 text-center">
                    <PlayerAvatar
                      displayName={selfPlayer.displayName}
                      equipped={selfPlayer.equipped}
                      size="xl"
                      videoStream={voice.localVideoStream}
                    />
                    <p className="text-xs text-zinc-300">{selfPlayer.displayName} (أنت)</p>
                  </div>
                )}
                {Object.entries(voice.remoteVideoStreams).map(([peerId, stream]) => {
                  const pl = room.players.find((p) => p.id === peerId);
                  if (!pl) return null;
                  return (
                    <div key={peerId} className="space-y-1.5 text-center">
                      <PlayerAvatar
                        displayName={pl.displayName}
                        equipped={pl.equipped}
                        size="xl"
                        videoStream={stream}
                      />
                      <p className="text-xs text-zinc-300">{pl.displayName}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* =========================================
            RIGHT COLUMN: PLAYERS ROSTER & MULTI-CHANNEL CHAT
        ========================================= */}
        <div className="lg:col-span-4 space-y-6">
          {/* Players List */}
          <div className="p-4 rounded-2xl bg-[#100E18] border border-white/10 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-white">
                اللاعبون ({room.players.length}/{room.settings.maxPlayers})
              </h3>
              <span className="text-xs text-zinc-400">الجولة {room.roundNumber}</span>
            </div>

            <div className="space-y-2">
              {room.players.map((p) => {
                const isSelf = p.id === user.id;
                const isMutedPeer = Boolean(voice.mutedPeers[p.id]);
                return (
                  <div
                    key={p.id}
                    className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                      p.isSpeaking
                        ? 'bg-emerald-950/30 border-emerald-500/40'
                        : 'bg-black/35 border-white/10'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PlayerAvatar
                        displayName={p.displayName}
                        equipped={p.equipped}
                        size="sm"
                        isSpeaking={p.isSpeaking}
                        eliminated={p.eliminated}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`text-sm font-bold truncate ${getNameColorClass(
                              p.equipped.nameColorId,
                            )}`}
                          >
                            {p.displayName}
                          </span>
                          {p.isHost && <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                        </div>
                        <p className="text-[11px] text-zinc-400 truncate">
                          {getTitleLabel(p.equipped.titleId)} · م{p.level}
                          {!p.connected && ' · منقطع'}
                          {p.isSpectator && ' · مشاهد'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {!isSelf && !p.id.startsWith('local_') && (
                        <>
                          <button
                            type="button"
                            onClick={() => voice.toggleMutePeer(p.id)}
                            title={isMutedPeer ? 'إلغاء كتم هذا اللاعب' : 'كتم صوت هذا اللاعب'}
                            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-zinc-300 cursor-pointer"
                          >
                            {isMutedPeer ? (
                              <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                            ) : (
                              <Volume2 className="w-3.5 h-3.5" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => setReportTargetId(p.id)}
                            title="إبلاغ عن سلوك مسيء"
                            className="p-1.5 rounded-lg bg-white/5 hover:bg-rose-950/60 text-zinc-400 hover:text-rose-300 cursor-pointer"
                          >
                            <Flag className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}

                      {isHost && !isSelf && (
                        <button
                          type="button"
                          onClick={() =>
                            sendWs({
                              type: p.id.startsWith('local_')
                                ? 'room:remove_local_seat'
                                : 'room:kick',
                              code: room.code,
                              targetId: p.id,
                              seatId: p.id,
                            })
                          }
                          title="طرد من الغرفة"
                          className="p-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-800/70 text-rose-300 cursor-pointer"
                        >
                          <UserX className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Report Inline Box */}
          {reportTargetId && (
            <form
              onSubmit={handleReportSubmit}
              className="p-4 rounded-2xl bg-rose-950/30 border border-rose-500/40 space-y-2.5"
            >
              <p className="text-xs font-bold text-rose-200">
                الإبلاغ عن اللاعب{' '}
                {room.players.find((p) => p.id === reportTargetId)?.displayName}
              </p>
              <input
                type="text"
                required
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                placeholder="اذكر سبب البلاغ..."
                className="w-full px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-xs text-white"
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold cursor-pointer"
                >
                  إرسال البلاغ
                </button>
                <button
                  type="button"
                  onClick={() => setReportTargetId(null)}
                  className="px-3 py-1.5 rounded-lg bg-white/10 text-zinc-300 text-xs cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            </form>
          )}

          {/* Multi-Channel Chat Box */}
          <div className="p-4 rounded-2xl bg-[#100E18] border border-white/10 flex flex-col h-[430px]">
            <div className="flex gap-1 p-1 rounded-xl bg-black/40 border border-white/10 mb-3">
              <button
                type="button"
                onClick={() => setChatTab('ROOM')}
                className={`flex-1 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  chatTab === 'ROOM' ? 'bg-violet-700 text-white' : 'text-zinc-400'
                }`}
              >
                الدردشة العامة
              </button>
              {(isImposterSelf || room.phase === 'ROUND_END') && (
                <button
                  type="button"
                  onClick={() => setChatTab('IMPOSTER_SECRET')}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    chatTab === 'IMPOSTER_SECRET' ? 'bg-rose-700 text-white' : 'text-rose-300'
                  }`}
                >
                  سرية الإمبوستر
                </button>
              )}
              {(isSpectatorOrEliminated || room.phase === 'ROUND_END') && (
                <button
                  type="button"
                  onClick={() => setChatTab('SPECTATOR')}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    chatTab === 'SPECTATOR' ? 'bg-zinc-700 text-white' : 'text-zinc-400'
                  }`}
                >
                  المشاهدون
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1 mb-3">
              {visibleMessages.length === 0 ? (
                <p className="text-xs text-zinc-500 text-center my-10">
                  لا توجد رسائل في هذه القناة بعد.
                </p>
              ) : (
                visibleMessages.map((m) => (
                  <div
                    key={m.id}
                    className={`p-2.5 rounded-xl text-xs ${
                      m.senderId === user.id
                        ? 'bg-violet-950/60 border border-violet-500/30'
                        : 'bg-black/40 border border-white/5'
                    }`}
                  >
                    <span className="font-bold text-violet-300 ml-1.5">{m.senderName}:</span>
                    <span className="text-zinc-100">
                      {m.emoji && <span className="ml-1">{m.emoji}</span>}
                      {m.text}
                    </span>
                  </div>
                ))
              )}
            </div>

            {/* Quick Emojis & Phrases */}
            <div className="flex gap-1 overflow-x-auto pb-2 mb-2">
              {QUICK_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={(e) => handleSendChat(e, em, em)}
                  className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/15 text-sm cursor-pointer shrink-0"
                >
                  {em}
                </button>
              ))}
              {QUICK_PHRASES.map((ph) => (
                <button
                  key={ph}
                  type="button"
                  onClick={(e) => handleSendChat(e, ph)}
                  className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/15 text-[11px] text-zinc-200 cursor-pointer whitespace-nowrap shrink-0"
                >
                  {ph}
                </button>
              ))}
            </div>

            <form onSubmit={(e) => handleSendChat(e)} className="flex gap-2">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder={
                  chatTab === 'IMPOSTER_SECRET'
                    ? 'رسالة سرية لشريكك...'
                    : 'اكتب رسالتك هنا...'
                }
                maxLength={240}
                className="flex-1 px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-xs text-white"
              />
              <button
                type="submit"
                className="p-2.5 rounded-xl bg-violet-700 hover:bg-violet-600 text-white cursor-pointer"
                aria-label="إرسال"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
