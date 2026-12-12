import React, { useEffect, useState } from 'react';
import { CalendarCheck, History, Settings, Trophy } from 'lucide-react';
import type { MatchHistoryRecord, PublicPlayerSummary, UserProfile } from '../../shared/types.ts';
import { api } from '../services/api.ts';
import { soundFx, type SoundSettings } from '../services/soundFx.ts';
import { PlayerAvatar } from './PlayerAvatar.tsx';

export const RankingPanel: React.FC = () => {
  const [tab, setTab] = useState<'GLOBAL' | 'WEEKLY'>('GLOBAL');
  const [globalRows, setGlobalRows] = useState<
    Array<PublicPlayerSummary & { rank: number; wins: number; gamesPlayed: number }>
  >([]);
  const [weeklyRows, setWeeklyRows] = useState<
    Array<PublicPlayerSummary & { rank: number; wins: number; gamesPlayed: number }>
  >([]);

  useEffect(() => {
    api
      .getRanking()
      .then((res) => {
        setGlobalRows(res.leaderboard);
        setWeeklyRows(res.weekly);
      })
      .catch(() => {});
  }, []);

  const rows = tab === 'GLOBAL' ? globalRows : weeklyRows;

  return (
    <div className="p-6 rounded-3xl bg-[#100E18] border border-white/10 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-black text-white flex items-center gap-2">
            <Trophy className="w-6 h-6 text-amber-400" />
            <span>لوحة التصنيف التنافسي</span>
          </h2>
          <p className="text-xs text-zinc-400 mt-1">
            العب مباريات Ranked لترتفع من البرونزي إلى الأسطوري وتكسب مكافآت نهاية الموسم.
          </p>
        </div>

        <div className="flex gap-1 p-1 rounded-xl bg-black/40 border border-white/10">
          <button
            type="button"
            onClick={() => setTab('GLOBAL')}
            className={`px-4 py-2 rounded-lg text-xs font-bold cursor-pointer ${
              tab === 'GLOBAL' ? 'bg-violet-700 text-white' : 'text-zinc-400'
            }`}
          >
            التصنيف العام (MMR)
          </button>
          <button
            type="button"
            onClick={() => setTab('WEEKLY')}
            className={`px-4 py-2 rounded-lg text-xs font-bold cursor-pointer ${
              tab === 'WEEKLY' ? 'bg-violet-700 text-white' : 'text-zinc-400'
            }`}
          >
            الترتيب الأسبوعي
          </button>
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="text-sm text-zinc-400 py-8 text-center">
          لا توجد بيانات تصنيف مسجلة بعد — العب أول مباراة لتظهر في اللوحة!
        </p>
      ) : (
        <div className="space-y-2.5">
          {rows.map((r) => (
            <div
              key={r.id}
              className="p-3.5 rounded-2xl bg-black/40 border border-white/10 flex items-center justify-between gap-4"
            >
              <div className="flex items-center gap-3">
                <span className="font-mono-code text-lg font-black text-amber-300 w-8 text-center tabular-nums">
                  #{r.rank}
                </span>
                <PlayerAvatar displayName={r.displayName} equipped={r.equipped} size="sm" />
                <div>
                  <p className="font-bold text-sm text-white">{r.displayName}</p>
                  <p className="text-xs text-zinc-400">
                    {r.rankTier} · {r.wins} فوز من {r.gamesPlayed} جولة
                  </p>
                </div>
              </div>
              <div className="text-left font-mono-code font-bold text-sm text-violet-300 tabular-nums">
                {tab === 'GLOBAL' ? `${r.mmr} MMR` : `${r.weeklyPoints} نقطة`}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const DailyChallengesPanel: React.FC<{
  user: UserProfile;
  onUserUpdate: (u: UserProfile) => void;
  onNotify: (title: string, msg: string) => void;
}> = ({ user, onUserUpdate, onNotify }) => {
  return (
    <div className="p-6 rounded-3xl bg-[#100E18] border border-white/10 space-y-5">
      <div>
        <h2 className="text-2xl font-black text-white flex items-center gap-2">
          <CalendarCheck className="w-6 h-6 text-emerald-400" />
          <span>التحديات اليومية المتجددة</span>
        </h2>
        <p className="text-xs text-zinc-400 mt-1">
          أكمل التحديات قبل منتصف الليل لتحصل على خبرة إضافية وعملات للمتجر.
        </p>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {user.dailyChallenges.map((ch) => {
          const pct = Math.min(100, Math.round((ch.progress / ch.target) * 100));
          const ready = ch.progress >= ch.target && !ch.claimed;
          return (
            <div
              key={ch.id}
              className="p-4 rounded-2xl bg-black/40 border border-white/10 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <p className="font-bold text-sm text-white">{ch.title}</p>
                <p className="text-xs text-zinc-400">{ch.description}</p>
                <div className="pt-1">
                  <div className="flex justify-between text-[11px] text-zinc-400 mb-1 tabular-nums">
                    <span>التقدم</span>
                    <span>
                      {ch.progress} / {ch.target}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                    <div
                      style={{ width: `${pct}%` }}
                      className="h-full bg-gradient-to-l from-emerald-500 to-violet-600"
                    />
                  </div>
                </div>
                <p className="text-xs text-amber-300">
                  +{ch.xpReward} XP · +{ch.coinReward} عملة
                </p>
              </div>

              <button
                type="button"
                disabled={!ready}
                onClick={async () => {
                  try {
                    const res = await api.claimChallenge(ch.id);
                    onUserUpdate(res.user);
                    soundFx.playWin();
                    onNotify('مكافأة التحدي', `حصلت على +${ch.xpReward} XP و +${ch.coinReward} عملة!`);
                  } catch (err) {
                    onNotify('تنبيه', err instanceof Error ? err.message : 'تعذر الاستلام');
                  }
                }}
                className={`w-full py-2 rounded-xl text-xs font-bold cursor-pointer ${
                  ch.claimed
                    ? 'bg-white/5 text-zinc-500 cursor-default'
                    : ready
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                      : 'bg-white/10 text-zinc-400 cursor-not-allowed'
                }`}
              >
                {ch.claimed ? 'تم الاستلام' : ready ? 'استلام المكافأة' : 'قيد التنفيذ'}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const MatchHistoryPanel: React.FC = () => {
  const [history, setHistory] = useState<MatchHistoryRecord[]>([]);

  useEffect(() => {
    api
      .getHistory()
      .then((res) => setHistory(res.history))
      .catch(() => {});
  }, []);

  return (
    <div className="p-6 rounded-3xl bg-[#100E18] border border-white/10 space-y-5">
      <h2 className="text-2xl font-black text-white flex items-center gap-2">
        <History className="w-6 h-6 text-violet-400" />
        <span>سجل المباريات السابقة</span>
      </h2>
      {history.length === 0 ? (
        <p className="text-sm text-zinc-400 py-8 text-center">
          لم تكمل أي مباراة بعد — ابدأ جولة لتُسجل هنا.
        </p>
      ) : (
        <div className="space-y-2.5">
          {history.map((m) => (
            <div
              key={m.id}
              className="p-4 rounded-2xl bg-black/40 border border-white/10 flex flex-wrap items-center justify-between gap-3"
            >
              <div>
                <p className="font-bold text-sm text-white">
                  <span className={m.won ? 'text-emerald-400' : 'text-rose-400'}>
                    {m.won ? 'انتصار' : 'هزيمة'}
                  </span>{' '}
                  · الكلمة: {m.secretWord} · غرفة {m.roomCode}
                </p>
                <p className="text-xs text-zinc-400 mt-0.5">
                  الوضع: {m.mode} · {m.playersCount} لاعبين ·{' '}
                  {new Date(m.playedAt).toLocaleString('ar-SA')}
                </p>
              </div>
              <div className="font-mono-code text-xs text-amber-300 tabular-nums">
                +{m.xpEarned} XP · +{m.coinsEarned} عملة
                {m.mmrDelta !== 0 ? ` · ${m.mmrDelta > 0 ? '+' : ''}${m.mmrDelta} MMR` : ''}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const SettingsPanel: React.FC = () => {
  const [audioPrefs, setAudioPrefs] = useState<SoundSettings>(() => soundFx.getSettings());

  const update = (patch: Partial<SoundSettings>) => {
    const next = { ...audioPrefs, ...patch };
    setAudioPrefs(next);
    soundFx.updateSettings(next);
  };

  return (
    <div className="max-w-2xl p-6 rounded-3xl bg-[#100E18] border border-white/10 space-y-5">
      <h2 className="text-2xl font-black text-white flex items-center gap-2">
        <Settings className="w-6 h-6 text-violet-400" />
        <span>إعدادات الصوت والتجربة</span>
      </h2>

      <div className="space-y-3">
        <label className="flex items-center justify-between p-4 rounded-2xl bg-black/40 border border-white/10 cursor-pointer">
          <div>
            <p className="font-bold text-sm text-white">المؤثرات الصوتية السينمائية</p>
            <p className="text-xs text-zinc-400">أصوات قلب البطاقة، التصويت، والعد التنازلي</p>
          </div>
          <input
            type="checkbox"
            checked={audioPrefs.sfxEnabled}
            onChange={(e) => update({ sfxEnabled: e.target.checked })}
            className="w-5 h-5 accent-violet-600"
          />
        </label>

        <label className="flex items-center justify-between p-4 rounded-2xl bg-black/40 border border-white/10 cursor-pointer">
          <div>
            <p className="font-bold text-sm text-white">الموسيقى الخلفية الغامضة</p>
            <p className="text-xs text-zinc-400">نغمة خلفية هادئة بأجواء التحقيق</p>
          </div>
          <input
            type="checkbox"
            checked={audioPrefs.musicEnabled}
            onChange={(e) => update({ musicEnabled: e.target.checked })}
            className="w-5 h-5 accent-violet-600"
          />
        </label>

        <label className="flex items-center justify-between p-4 rounded-2xl bg-black/40 border border-white/10 cursor-pointer">
          <div>
            <p className="font-bold text-sm text-white">الاهتزازات التفاعلية (للهواتف)</p>
            <p className="text-xs text-zinc-400">اهتزاز خفيف عند كشف البطاقة أو إعلان الإمبوستر</p>
          </div>
          <input
            type="checkbox"
            checked={audioPrefs.vibrationEnabled}
            onChange={(e) => update({ vibrationEnabled: e.target.checked })}
            className="w-5 h-5 accent-violet-600"
          />
        </label>

        <div className="p-4 rounded-2xl bg-black/40 border border-white/10 space-y-2">
          <div className="flex justify-between text-sm">
            <span className="font-bold text-white">مستوى الصوت العام للمؤثرات</span>
            <span className="font-mono-code text-violet-300 tabular-nums">
              {Math.round(audioPrefs.masterVolume * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={audioPrefs.masterVolume}
            onChange={(e) => update({ masterVolume: Number(e.target.value) })}
            className="w-full accent-violet-600"
          />
        </div>
      </div>
    </div>
  );
};
