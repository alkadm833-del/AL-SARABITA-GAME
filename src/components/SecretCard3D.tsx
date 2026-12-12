import React, { useState } from 'react';
import { Eye, EyeOff, Lock, Shield, Sparkles } from 'lucide-react';
import type { SecretPlayerView, SpecialRole } from '../../shared/types.ts';
import { soundFx } from '../services/soundFx.ts';

interface SecretCard3DProps {
  secret: SecretPlayerView | null;
  alreadyViewed: boolean;
  cardSkinId: string;
  singlePhoneMode: boolean;
  currentPlayerName?: string;
  onRequestView: () => void;
  onConfirmHide: () => void;
}

const ROLE_ARABIC: Record<SpecialRole, { label: string; desc: string }> = {
  CREWMATE: { label: 'عضو الفريق', desc: 'اعرف الكلمة السرية واطرح أسئلة ذكية دون كشفها.' },
  IMPOSTER: { label: 'إمبوستر', desc: 'تظاهر بأنك تعرف الكلمة واستنتجها من نقاش الآخرين!' },
  MASTER_IMPOSTER: {
    label: 'الإمبوستر المحترف',
    desc: 'لديك قدرة تشويش واحدة على المحقق بالإضافة لتلميح خاص.',
  },
  DETECTIVE: {
    label: 'المحقق',
    desc: 'يمكنك فحص هوية لاعب واحد سراً أثناء النقاش.',
  },
  DOCTOR: {
    label: 'الطبيب',
    desc: 'يمكنك حماية لاعب واحد من الطرد في التصويت.',
  },
  GUARD: {
    label: 'الحارس',
    desc: 'يمكنك تحصين لاعب ضد قدرات التشويش والخداع.',
  },
  TRICKSTER: {
    label: 'المخادع',
    desc: 'يمكنك زرع الشكوك حول لاعب لإرباك الإمبوستر.',
  },
};

export const SecretCard3D: React.FC<SecretCard3DProps> = ({
  secret,
  alreadyViewed,
  cardSkinId,
  singlePhoneMode,
  currentPlayerName,
  onRequestView,
  onConfirmHide,
}) => {
  const [flipped, setFlipped] = useState(false);
  const [handoffReady, setHandoffReady] = useState(!singlePhoneMode);

  const skinAccent =
    cardSkinId === 'cs_crimson_velvet'
      ? 'border-rose-500/60 from-rose-950/80 via-[#120A14] to-black'
      : cardSkinId === 'cs_violet_eclipse'
        ? 'border-violet-500/60 from-violet-950/80 via-[#0E0B1A] to-black'
        : 'border-white/20 from-[#161324] via-[#0C0A13] to-black';

  const handleFlipOpen = () => {
    if (alreadyViewed && !singlePhoneMode) return;
    soundFx.playCardFlip();
    onRequestView();
    setFlipped(true);
  };

  const handleConfirm = () => {
    soundFx.playCardFlip();
    setFlipped(false);
    if (singlePhoneMode) {
      setHandoffReady(false);
    }
    onConfirmHide();
  };

  if (singlePhoneMode && !handoffReady) {
    return (
      <div className="max-w-md mx-auto p-8 rounded-3xl bg-[#110E1B] border border-violet-500/30 text-center space-y-5">
        <div className="w-16 h-16 mx-auto rounded-2xl bg-violet-950/70 border border-violet-400/30 flex items-center justify-center text-violet-200">
          <Shield className="w-8 h-8" />
        </div>
        <div>
          <p className="text-sm text-zinc-400 mb-1">شاشة الانتظار الآمنة — هاتف واحد</p>
          <h3 className="text-2xl font-extrabold text-white">
            مرّر الهاتف إلى: <span className="text-rose-400">{currentPlayerName}</span>
          </h3>
        </div>
        <p className="text-sm text-zinc-300 leading-relaxed">
          تأكد أن باقي اللاعبين لا ينظرون إلى الشاشة قبل الضغط على الزر أدناه.
        </p>
        <button
          type="button"
          onClick={() => setHandoffReady(true)}
          className="w-full py-3.5 px-6 rounded-xl bg-gradient-to-r from-violet-700 to-rose-600 text-white font-bold cursor-pointer hover:brightness-110 transition-all"
        >
          أنا {currentPlayerName} — جاهز لرؤية بطاقتي
        </button>
      </div>
    );
  }

  if (alreadyViewed && !flipped && !singlePhoneMode) {
    return (
      <div className="max-w-md mx-auto p-8 rounded-3xl bg-[#100E18] border border-white/10 text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-zinc-900 border border-white/10 flex items-center justify-center text-zinc-300">
          <Lock className="w-6 h-6" />
        </div>
        <h3 className="text-xl font-bold text-white">تم تأمين بطاقتك السرية</h3>
        <p className="text-sm text-zinc-400 leading-relaxed">
          لا يمكن إعادة فتح البطاقة بعد الاطلاع عليها وإخفائها لحماية سرية الجولة ومنع كشفها على
          الشاشة. بانتظار بقية اللاعبين...
        </p>
      </div>
    );
  }

  const roleMeta = secret ? ROLE_ARABIC[secret.role] : null;

  return (
    <div className="max-w-sm mx-auto">
      <div className="perspective-1200 w-full h-[430px]">
        <div
          className={`relative w-full h-full preserve-3d transition-transform duration-700 ease-out ${
            flipped && secret ? 'rotate-y-180' : ''
          }`}
        >
          {/* Card Back */}
          <div
            onClick={handleFlipOpen}
            className="absolute inset-0 backface-hidden rounded-3xl overflow-hidden border-2 border-violet-500/40 bg-[#0D0B14] shadow-2xl cursor-pointer group"
          >
            <img
              src="/src/assets/images/card_back_obsidian_1797094719396.jpg"
              alt="ظهر البطاقة السرية"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent flex flex-col justify-end p-6 text-center">
              <div className="inline-flex items-center justify-center gap-2 text-sm font-bold text-white bg-black/70 border border-white/20 rounded-xl py-3 px-4">
                <Eye className="w-4 h-4 text-rose-400" />
                <span>اضغط لقلب البطاقة وكشف سرك</span>
              </div>
            </div>
          </div>

          {/* Card Front (Revealed) */}
          <div
            className={`absolute inset-0 backface-hidden rotate-y-180 rounded-3xl border-2 bg-gradient-to-b p-6 flex flex-col justify-between shadow-2xl ${skinAccent}`}
          >
            {secret && roleMeta ? (
              <>
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span>{secret.categoryLabel}</span>
                  <span className="font-mono-code">CONFIDENTIAL</span>
                </div>

                <div className="text-center space-y-4 my-auto">
                  <div
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold ${
                      secret.isImposter
                        ? 'bg-rose-950/90 text-rose-200 border border-rose-500/40'
                        : 'bg-violet-950/90 text-violet-200 border border-violet-500/40'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{roleMeta.label}</span>
                  </div>

                  {secret.secretWord ? (
                    <div className="py-5 px-4 rounded-2xl bg-black/50 border border-white/10">
                      <p className="text-xs text-zinc-400 mb-1.5">الكلمة السرية</p>
                      <p className="text-3xl font-black text-white tracking-tight">
                        {secret.secretWord}
                      </p>
                    </div>
                  ) : (
                    <div className="py-5 px-4 rounded-2xl bg-rose-950/40 border border-rose-500/30">
                      <p className="text-xs text-rose-300 mb-1.5">بطاقة فارغة</p>
                      <p className="text-2xl font-black text-rose-200">أنت الإمبوستر!</p>
                      <p className="text-xs text-zinc-300 mt-2">
                        لا تملك الكلمة السرية — استنتجها بذكاء من أسئلة اللاعبين.
                      </p>
                    </div>
                  )}

                  <p className="text-xs text-zinc-300 leading-relaxed">{roleMeta.desc}</p>

                  {secret.hintText && (
                    <p className="text-xs text-amber-300 bg-amber-950/40 border border-amber-500/30 rounded-xl p-2.5">
                      {secret.hintText}
                    </p>
                  )}

                  {secret.fellowImposters.length > 0 && (
                    <div className="text-xs text-rose-200 bg-rose-950/50 border border-rose-500/30 rounded-xl p-2.5">
                      شريكك في الخداع:{' '}
                      {secret.fellowImposters.map((f) => f.displayName).join(' ، ')}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleConfirm}
                  className="w-full py-3 px-4 rounded-xl bg-white text-black font-bold text-sm flex items-center justify-center gap-2 hover:bg-zinc-200 transition-colors cursor-pointer"
                >
                  <EyeOff className="w-4 h-4" />
                  <span>
                    {singlePhoneMode ? 'إخفاء وتمرير الهاتف للتالي' : 'حفظت الكلمة — إخفاء البطاقة'}
                  </span>
                </button>
              </>
            ) : (
              <div className="m-auto text-center text-zinc-400">جاري جلب البطاقة...</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
