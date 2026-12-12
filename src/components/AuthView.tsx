import React, { useState } from 'react';
import { motion } from 'motion/react';
import { ArrowLeft, Eye, KeyRound, ShieldCheck, UserPlus, Users } from 'lucide-react';
import { api, setAuthToken } from '../services/api.ts';
import type { UserProfile } from '../../shared/types.ts';

interface AuthViewProps {
  pendingRoomCode: string | null;
  onAuthenticated: (token: string, user: UserProfile) => void;
}

export const AuthView: React.FC<AuthViewProps> = ({ pendingRoomCode, onAuthenticated }) => {
  const [tab, setTab] = useState<'GUEST' | 'LOGIN' | 'REGISTER'>('GUEST');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (tab === 'GUEST') {
        const res = await api.guest(displayName || 'محقق جديد');
        setAuthToken(res.token);
        onAuthenticated(res.token, res.user);
      } else if (tab === 'LOGIN') {
        const res = await api.login(username, password);
        setAuthToken(res.token);
        onAuthenticated(res.token, res.user);
      } else {
        const res = await api.register(username, displayName, password);
        setAuthToken(res.token);
        onAuthenticated(res.token, res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إتمام العملية');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen relative flex items-center justify-center px-4 py-10 overflow-hidden">
      {/* Background cinematic artwork with measured scrim */}
      <div className="absolute inset-0 pointer-events-none">
        <img
          src="/src/assets/images/hero_noir_table_1797094719869.jpg"
          alt="طاولة التحقيق السرية"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover opacity-30"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#07060B] via-[#07060B]/85 to-[#07060B]/70" />
      </div>

      <div className="relative z-10 w-full max-w-5xl grid lg:grid-cols-12 gap-8 items-stretch">
        {/* Brand & Atmosphere Hero Panel */}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-6 flex flex-col justify-between p-8 rounded-3xl bg-[#100E18]/90 border border-white/10"
        >
          <div>
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.6 }}
              className="flex items-center gap-4 mb-6"
            >
              <img
                src="/src/assets/images/sarabita_emblem_1797094719679.jpg"
                alt="شعار السرابتة"
                referrerPolicy="no-referrer"
                className="w-20 h-20 rounded-2xl object-cover border border-violet-500/40 shadow-lg shadow-violet-950/50"
              />
              <div>
                <h1 className="text-4xl font-black tracking-tight text-white">السرابتة</h1>
                <p className="font-mono-code text-sm tracking-widest text-rose-400 mt-1">
                  AL-SARABITA
                </p>
              </div>
            </motion.div>

            <h2 className="text-2xl font-bold text-zinc-100 leading-snug mb-4">
              لعبة الخداع والغموض والتحدي الجماعي أونلاين
            </h2>
            <p className="text-zinc-300 leading-relaxed text-base mb-6">
              ادخل مع أصدقائك إلى غرفة خاصة من الهاتف أو الحاسوب. كلمة سرية واحدة تجمعكم، وإمبوستر
              خفي يحاول التسلل بين الأسئلة واكتشاف السر قبل أن يكشفه التصويت.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-4 pt-6 border-t border-white/10 text-sm">
            <div>
              <div className="text-violet-300 font-bold mb-1 flex items-center gap-1.5">
                <Users className="w-4 h-4" />
                <span>3 – 7 لاعبين</span>
              </div>
              <p className="text-xs text-zinc-400">غرف خاصة أو عامة فورية</p>
            </div>
            <div>
              <div className="text-rose-400 font-bold mb-1 flex items-center gap-1.5">
                <Eye className="w-4 h-4" />
                <span>كلمات محمية</span>
              </div>
              <p className="text-xs text-zinc-400">تشفير خادمي يمنع التسريب</p>
            </div>
            <div>
              <div className="text-zinc-100 font-bold mb-1 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4" />
                <span>صوت حقيقي</span>
              </div>
              <p className="text-xs text-zinc-400">محادثة WebRTC وقناة سرية</p>
            </div>
          </div>
        </motion.div>

        {/* Auth Form Card */}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-6 p-8 rounded-3xl bg-[#110F1B]/95 border border-white/10 flex flex-col justify-center"
        >
          {pendingRoomCode && (
            <div className="mb-5 p-3.5 rounded-xl bg-violet-950/60 border border-violet-500/40 text-sm text-violet-100">
              تمت دعوتك للانضمام إلى الغرفة <span className="font-mono-code font-bold text-white mx-1">{pendingRoomCode}</span> — سجّل اسمك للدخول مباشرة.
            </div>
          )}

          {/* Mode Tabs */}
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-black/40 border border-white/10 mb-6">
            <button
              type="button"
              onClick={() => {
                setTab('GUEST');
                setError(null);
              }}
              className={`py-2.5 px-3 rounded-lg text-sm font-bold transition-colors whitespace-nowrap ${
                tab === 'GUEST'
                  ? 'bg-violet-700 text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              دخول سريع
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('LOGIN');
                setError(null);
              }}
              className={`py-2.5 px-3 rounded-lg text-sm font-bold transition-colors whitespace-nowrap ${
                tab === 'LOGIN'
                  ? 'bg-violet-700 text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              تسجيل الدخول
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('REGISTER');
                setError(null);
              }}
              className={`py-2.5 px-3 rounded-lg text-sm font-bold transition-colors whitespace-nowrap ${
                tab === 'REGISTER'
                  ? 'bg-violet-700 text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              حساب جديد
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {tab !== 'LOGIN' && (
              <div>
                <label className="block text-sm font-semibold text-zinc-200 mb-1.5">
                  الاسم الظاهر في اللعبة
                </label>
                <input
                  type="text"
                  required={tab === 'REGISTER'}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="مثال: صقر الليل"
                  maxLength={24}
                  className="w-full px-4 py-3 rounded-xl bg-black/50 border border-white/15 text-white placeholder-zinc-500 focus:outline-none focus:border-violet-500"
                />
              </div>
            )}

            {tab !== 'GUEST' && (
              <>
                <div>
                  <label className="block text-sm font-semibold text-zinc-200 mb-1.5">
                    اسم المستخدم (بالإنجليزية)
                  </label>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="falcon_99"
                    maxLength={20}
                    className="w-full px-4 py-3 rounded-xl bg-black/50 border border-white/15 text-white placeholder-zinc-500 focus:outline-none focus:border-violet-500 text-left font-mono-code"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-zinc-200 mb-1.5">
                    كلمة المرور
                  </label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    maxLength={64}
                    className="w-full px-4 py-3 rounded-xl bg-black/50 border border-white/15 text-white placeholder-zinc-500 focus:outline-none focus:border-violet-500 text-left"
                  />
                </div>
              </>
            )}

            {error && (
              <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-500/40 text-sm text-rose-200">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 px-6 rounded-xl bg-gradient-to-r from-rose-600 to-violet-700 hover:from-rose-500 hover:to-violet-600 text-white font-bold text-base flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
            >
              {tab === 'GUEST' && <ArrowLeft className="w-4 h-4" />}
              {tab === 'LOGIN' && <KeyRound className="w-4 h-4" />}
              {tab === 'REGISTER' && <UserPlus className="w-4 h-4" />}
              <span>
                {loading
                  ? 'جاري التحقق...'
                  : tab === 'GUEST'
                    ? 'دخول فوري كضيف'
                    : tab === 'LOGIN'
                      ? 'دخول إلى الحساب'
                      : 'إنشاء حساب وحفظ التقدم'}
              </span>
            </button>
          </form>

          <p className="text-xs text-zinc-400 mt-5 leading-relaxed">
            الحساب المسجل يحفظ نقاط التصنيف، الإنجازات، العملات، قائمة الأصدقاء، وسجل المباريات عبر
            الجلسات والأجهزة.
          </p>
        </motion.div>
      </div>
    </div>
  );
};
