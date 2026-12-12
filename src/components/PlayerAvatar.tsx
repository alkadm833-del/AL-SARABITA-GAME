import React, { useEffect, useRef } from 'react';
import { ShieldAlert } from 'lucide-react';
import { SHOP_ITEMS } from '../../shared/catalog.ts';
import type { EquippedCosmetics } from '../../shared/types.ts';

interface PlayerAvatarProps {
  displayName: string;
  equipped: EquippedCosmetics;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  isSpeaking?: boolean;
  videoStream?: MediaStream | null;
  eliminated?: boolean;
}

const SIZE_CLASSES: Record<NonNullable<PlayerAvatarProps['size']>, string> = {
  sm: 'w-9 h-9 text-xs',
  md: 'w-12 h-12 text-sm',
  lg: 'w-16 h-16 text-lg',
  xl: 'w-24 h-24 text-2xl',
};

export function getNameColorClass(nameColorId: string): string {
  const found = SHOP_ITEMS.find((i) => i.id === nameColorId && i.category === 'nameColorId');
  return found?.previewValue ?? 'text-zinc-100';
}

export function getTitleLabel(titleId: string): string {
  const found = SHOP_ITEMS.find((i) => i.id === titleId && i.category === 'titleId');
  return found?.previewValue ?? 'عميل مبتدئ';
}

export const PlayerAvatar: React.FC<PlayerAvatarProps> = ({
  displayName,
  equipped,
  size = 'md',
  isSpeaking = false,
  videoStream = null,
  eliminated = false,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const avatarItem = SHOP_ITEMS.find((i) => i.id === equipped.avatarId);
  const frameItem = SHOP_ITEMS.find((i) => i.id === equipped.frameId);
  const frameClass = frameItem?.previewValue ?? 'border-white/20';

  useEffect(() => {
    if (videoRef.current && videoStream) {
      videoRef.current.srcObject = videoStream;
    }
  }, [videoStream]);

  const initial = displayName.trim().charAt(0) || 'س';

  return (
    <div className="relative inline-flex items-center justify-center shrink-0">
      <div
        className={`relative overflow-hidden rounded-2xl border-2 bg-[#14111F] transition-transform duration-200 ${SIZE_CLASSES[size]} ${frameClass} ${
          isSpeaking ? 'ring-4 ring-emerald-400/50 scale-105' : ''
        } ${eliminated ? 'grayscale opacity-50' : ''}`}
      >
        {videoStream ? (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="w-full h-full object-cover"
          />
        ) : avatarItem?.previewValue ? (
          <img
            src={avatarItem.previewValue}
            alt={displayName}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-violet-950 to-rose-950 font-bold text-white">
            {initial}
          </div>
        )}
      </div>

      {eliminated && (
        <span
          title="مستبعد من الجولة"
          className="absolute -bottom-1 -left-1 w-5 h-5 rounded-full bg-rose-700 border border-black flex items-center justify-center text-white"
        >
          <ShieldAlert className="w-3 h-3" />
        </span>
      )}
    </div>
  );
};
