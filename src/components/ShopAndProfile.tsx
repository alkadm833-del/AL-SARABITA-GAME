import React, { useState } from 'react';
import { Award, Check, Coins, Crown, ShoppingBag, User } from 'lucide-react';
import {
  ACHIEVEMENTS_CATALOG,
  SHOP_ITEMS,
  xpForLevel,
} from '../../shared/catalog.ts';
import type { EquippedCosmetics, ShopItem, UserProfile } from '../../shared/types.ts';
import { api } from '../services/api.ts';
import { getTitleLabel, PlayerAvatar } from './PlayerAvatar.tsx';

interface ShopAndProfileProps {
  mode: 'SHOP' | 'PROFILE';
  user: UserProfile;
  onUserUpdate: (u: UserProfile) => void;
  onNotify: (title: string, msg: string) => void;
}

const CATEGORY_LABELS: Record<keyof EquippedCosmetics, string> = {
  avatarId: 'الشخصيات الرمزية',
  frameId: 'إطارات الصور',
  nameColorId: 'ألوان الأسماء',
  cardSkinId: 'أشكال البطاقات',
  winEffectId: 'تأثيرات الفوز',
  entranceEffectId: 'مؤثرات الدخول',
  titleId: 'الألقاب الخاصة',
};

export const ShopAndProfile: React.FC<ShopAndProfileProps> = ({
  mode,
  user,
  onUserUpdate,
  onNotify,
}) => {
  const [shopCategory, setShopCategory] = useState<keyof EquippedCosmetics>('avatarId');
  const [editingName, setEditingName] = useState(user.displayName);
  const [saving, setSaving] = useState(false);

  const currentLevelXp = xpForLevel(user.level);
  const nextLevelXp = xpForLevel(user.level + 1);
  const progressPct = Math.min(
    100,
    Math.max(
      0,
      Math.round(((user.xp - currentLevelXp) / Math.max(1, nextLevelXp - currentLevelXp)) * 100),
    ),
  );
  const winRate =
    user.stats.gamesPlayed > 0
      ? Math.round((user.stats.wins / user.stats.gamesPlayed) * 100)
      : 0;

  const handleBuyOrEquip = async (item: ShopItem) => {
    try {
      const res = await api.buyShopItem(item.id);
      onUserUpdate(res.user);
      onNotify('المتجر', res.message);
    } catch (err) {
      onNotify('تنبيه', err instanceof Error ? err.message : 'تعذر الشراء');
    }
  };

  if (mode === 'PROFILE') {
    return (
      <div className="space-y-6">
        <div className="p-6 rounded-3xl bg-[#100E18] border border-white/10 flex flex-wrap items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <PlayerAvatar displayName={user.displayName} equipped={user.equipped} size="xl" />
            <div>
              <h2 className="text-2xl font-black text-white">{user.displayName}</h2>
              <p className="text-sm text-violet-300 font-semibold">
                {getTitleLabel(user.equipped.titleId)} · التصنيف: {user.rankTier} ({user.mmr})
              </p>
              <div className="mt-3 w-64 max-w-full">
                <div className="flex justify-between text-xs text-zinc-400 mb-1 tabular-nums">
                  <span>المستوى {user.level}</span>
                  <span>{user.xp} / {nextLevelXp} XP</span>
                </div>
                <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                  <div
                    style={{ width: `${progressPct}%` }}
                    className="h-full bg-gradient-to-l from-rose-500 to-violet-600"
                  />
                </div>
              </div>
            </div>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSaving(true);
              try {
                const res = await api.updateProfile({ displayName: editingName });
                onUserUpdate(res.user);
                onNotify('الملف الشخصي', 'تم تحديث الاسم بنجاح');
              } catch (err) {
                onNotify('خطأ', err instanceof Error ? err.message : 'فشل التحديث');
              } finally {
                setSaving(false);
              }
            }}
            className="flex gap-2 items-center"
          >
            <input
              type="text"
              value={editingName}
              onChange={(e) => setEditingName(e.target.value)}
              maxLength={24}
              className="px-3.5 py-2.5 rounded-xl bg-black/50 border border-white/15 text-sm text-white"
            />
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2.5 rounded-xl bg-violet-700 hover:bg-violet-600 text-white text-sm font-bold cursor-pointer"
            >
              حفظ الاسم
            </button>
          </form>
        </div>

        {/* Stats Strip */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: 'إجمالي الجولات', value: user.stats.gamesPlayed },
            { label: 'عدد الانتصارات', value: user.stats.wins },
            { label: 'نسبة الانتصار', value: `${winRate}%` },
            { label: 'مرات اللعب كإمبوستر', value: user.stats.imposterGames },
          ].map((s) => (
            <div
              key={s.label}
              className="p-4 rounded-2xl bg-[#100E18] border border-white/10 text-center"
            >
              <p className="text-xs text-zinc-400 mb-1">{s.label}</p>
              <p className="text-2xl font-black text-white tabular-nums">{s.value}</p>
            </div>
          ))}
        </div>

        {/* Achievements */}
        <div className="p-6 rounded-3xl bg-[#100E18] border border-white/10 space-y-4">
          <h3 className="text-lg font-extrabold text-white flex items-center gap-2">
            <Award className="w-5 h-5 text-amber-400" />
            <span>الإنجازات ({user.unlockedAchievements.length}/{ACHIEVEMENTS_CATALOG.length})</span>
          </h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {ACHIEVEMENTS_CATALOG.map((ach) => {
              const unlocked = user.unlockedAchievements.includes(ach.id);
              return (
                <div
                  key={ach.id}
                  className={`p-4 rounded-2xl border ${
                    unlocked
                      ? 'bg-violet-950/35 border-violet-500/40'
                      : 'bg-black/30 border-white/10 opacity-65'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <p className="font-bold text-sm text-white">{ach.title}</p>
                    {unlocked && <Check className="w-4 h-4 text-emerald-400" />}
                  </div>
                  <p className="text-xs text-zinc-400 mb-2">{ach.description}</p>
                  <p className="text-[11px] text-amber-300">
                    المكافأة: +{ach.rewardCoins} عملة · +{ach.rewardXp} XP
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // SHOP MODE
  const filteredItems = SHOP_ITEMS.filter((i) => i.category === shopCategory);

  return (
    <div className="space-y-6">
      <div className="p-5 rounded-3xl bg-[#100E18] border border-white/10 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-black text-white flex items-center gap-2">
            <ShoppingBag className="w-6 h-6 text-rose-400" />
            <span>متجر التخصيص والمظهر</span>
          </h2>
          <p className="text-xs text-zinc-400 mt-1">
            جميع العناصر تجميلية فقط وتُشترى بالعملات المكتسبة من اللعب — لا تمنح أي أفضلية تنافسية.
          </p>
        </div>
        <div className="px-4 py-2 rounded-xl bg-amber-950/50 border border-amber-500/40 flex items-center gap-2 text-amber-300 font-extrabold tabular-nums">
          <Coins className="w-5 h-5" />
          <span>{user.coins} عملة</span>
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {(Object.keys(CATEGORY_LABELS) as Array<keyof EquippedCosmetics>).map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setShopCategory(cat)}
            className={`px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              shopCategory === cat
                ? 'bg-violet-700 text-white'
                : 'bg-[#100E18] border border-white/10 text-zinc-300 hover:text-white'
            }`}
          >
            {CATEGORY_LABELS[cat]}
          </button>
        ))}
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredItems.map((item) => {
          const owned = user.unlockedItems.includes(item.id);
          const equipped = user.equipped[item.category] === item.id;
          return (
            <div
              key={item.id}
              className={`p-5 rounded-2xl border flex flex-col justify-between gap-4 ${
                equipped
                  ? 'bg-violet-950/40 border-violet-500'
                  : 'bg-[#100E18] border-white/10'
              }`}
            >
              <div className="space-y-3">
                {item.category === 'avatarId' && (
                  <img
                    src={item.previewValue}
                    alt={item.name}
                    referrerPolicy="no-referrer"
                    className="w-20 h-20 rounded-2xl object-cover border border-white/15"
                  />
                )}
                {item.category === 'titleId' && (
                  <div className="inline-flex items-center gap-1.5 text-amber-300 font-bold text-sm">
                    <Crown className="w-4 h-4" />
                    <span>{item.previewValue}</span>
                  </div>
                )}
                {item.category === 'nameColorId' && (
                  <p className={`text-lg font-extrabold ${item.previewValue}`}>{user.displayName}</p>
                )}
                <div>
                  <h4 className="font-bold text-base text-white">{item.name}</h4>
                  <p className="text-xs text-zinc-400 mt-1">{item.description}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleBuyOrEquip(item)}
                disabled={equipped}
                className={`w-full py-2.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                  equipped
                    ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-500/40 cursor-default'
                    : owned
                      ? 'bg-violet-700 hover:bg-violet-600 text-white'
                      : 'bg-rose-600 hover:bg-rose-500 text-white'
                }`}
              >
                {equipped
                  ? 'مُجهز حالياً'
                  : owned
                    ? 'تجهيز الآن'
                    : `شراء مقابل ${item.price} عملة`}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
