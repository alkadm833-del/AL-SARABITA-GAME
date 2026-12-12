import type { AchievementDef, EquippedCosmetics, ShopItem } from './types.ts';

export const DEFAULT_EQUIPPED: EquippedCosmetics = {
  avatarId: 'av_detective',
  frameId: 'fr_obsidian',
  nameColorId: 'nc_ivory',
  cardSkinId: 'cs_royal_obsidian',
  winEffectId: 'we_crimson_flash',
  entranceEffectId: 'ee_shadow_step',
  titleId: 'tt_novice',
};

export const STARTER_UNLOCKED_ITEMS: string[] = [
  'av_detective',
  'av_strategist',
  'fr_obsidian',
  'nc_ivory',
  'cs_royal_obsidian',
  'we_crimson_flash',
  'ee_shadow_step',
  'tt_novice',
];

export const SHOP_ITEMS: ShopItem[] = [
  // Avatars
  {
    id: 'av_detective',
    category: 'avatarId',
    name: 'المحقق الغامض',
    description: 'صورة شخصية كلاسيكية بأجواء التحقيق الليلية.',
    price: 0,
    previewValue: '/src/assets/images/avatar_detective_1797094719467.jpg',
  },
  {
    id: 'av_strategist',
    category: 'avatarId',
    name: 'الحارسة التكتيكية',
    description: 'شخصية تحليلية حادة الملاحظة.',
    price: 0,
    previewValue: '/src/assets/images/avatar_strategist_1797094720124.jpg',
  },
  {
    id: 'av_imposter',
    category: 'avatarId',
    name: 'شبح السرابتة المقنع',
    description: 'الرداء القرمزي والقناع الفضي لمحترفي الخداع.',
    price: 250,
    previewValue: '/src/assets/images/avatar_imposter_1797094722585.jpg',
  },
  {
    id: 'av_emblem',
    category: 'avatarId',
    name: 'ختم القناع الأرجواني',
    description: 'شعار السرابتة الفاخر كصورة رمزية رسمية.',
    price: 400,
    previewValue: '/src/assets/images/sarabita_emblem_1797094719679.jpg',
  },

  // Frames
  {
    id: 'fr_obsidian',
    category: 'frameId',
    name: 'إطار الأوبسيديان',
    description: 'إطار داكن رفيع وأنيق.',
    price: 0,
    previewValue: 'border-white/20',
  },
  {
    id: 'fr_amethyst',
    category: 'frameId',
    name: 'إطار الجمشت الملكي',
    description: 'حافة بنفسجية متوهجة بنبض التحقيق.',
    price: 180,
    previewValue: 'border-violet-500 ring-2 ring-violet-500/30',
  },
  {
    id: 'fr_crimson',
    category: 'frameId',
    name: 'إطار الدم القرمزي',
    description: 'إطار أحمر حاد يعكس خطورة الإمبوستر.',
    price: 300,
    previewValue: 'border-rose-500 ring-2 ring-rose-500/35',
  },
  {
    id: 'fr_gold_noir',
    category: 'frameId',
    name: 'إطار النخبة الذهبي',
    description: 'إطار معدني مذهب لأصحاب التصنيف العالي.',
    price: 550,
    previewValue: 'border-amber-400 ring-2 ring-amber-400/35',
  },

  // Name Colors
  {
    id: 'nc_ivory',
    category: 'nameColorId',
    name: 'أبيض عاجي',
    description: 'لون الاسم الافتراضي الواضح.',
    price: 0,
    previewValue: 'text-zinc-100',
  },
  {
    id: 'nc_violet',
    category: 'nameColorId',
    name: 'بنفسجي ملكي',
    description: 'بريق أرجواني هادئ للاسم.',
    price: 140,
    previewValue: 'text-violet-300',
  },
  {
    id: 'nc_crimson',
    category: 'nameColorId',
    name: 'ياقوتي قرمزي',
    description: 'لون أحمر داكن لافت للانتباه.',
    price: 200,
    previewValue: 'text-rose-400',
  },
  {
    id: 'nc_amber',
    category: 'nameColorId',
    name: 'ذهبي عتيق',
    description: 'لون ذهبي دافئ يليق بالأساطير.',
    price: 350,
    previewValue: 'text-amber-300',
  },

  // Card Skins
  {
    id: 'cs_royal_obsidian',
    category: 'cardSkinId',
    name: 'بطاقة الأوبسيديان المنقوشة',
    description: 'التصميم الرسمي بنقوش عربية دقيقة.',
    price: 0,
    previewValue: 'obsidian',
  },
  {
    id: 'cs_crimson_velvet',
    category: 'cardSkinId',
    name: 'بطاقة المخمل القرمزي',
    description: 'خلفية قرمزية عميقة مع ختم ذهبي.',
    price: 280,
    previewValue: 'crimson',
  },
  {
    id: 'cs_violet_eclipse',
    category: 'cardSkinId',
    name: 'بطاقة الكسوف البنفسجي',
    description: 'أطراف بنفسجية مشعة وتدرج ظلامي.',
    price: 320,
    previewValue: 'violet',
  },

  // Win Effects
  {
    id: 'we_crimson_flash',
    category: 'winEffectId',
    name: 'ومضة الظل',
    description: 'تأثير انتصار كلاسيكي أنيق.',
    price: 0,
    previewValue: 'shadow',
  },
  {
    id: 'we_royal_aura',
    category: 'winEffectId',
    name: 'هالة الانتصار الملكية',
    description: 'إشعاع أرجواني وقرمزي عند الفوز.',
    price: 260,
    previewValue: 'royal',
  },
  {
    id: 'we_golden_verdict',
    category: 'winEffectId',
    name: 'حكم العدالة الذهبي',
    description: 'توهج ذهبي سينمائي في شاشة النتيجة.',
    price: 450,
    previewValue: 'golden',
  },

  // Entrance Effects
  {
    id: 'ee_shadow_step',
    category: 'entranceEffectId',
    name: 'دخول هادئ',
    description: 'دخول سلس إلى الغرفة.',
    price: 0,
    previewValue: 'quiet',
  },
  {
    id: 'ee_phantom_smoke',
    category: 'entranceEffectId',
    name: 'ظهور الشبح',
    description: 'تنبيه خاص باللون القرمزي عند انضمامك.',
    price: 220,
    previewValue: 'phantom',
  },

  // Titles
  {
    id: 'tt_novice',
    category: 'titleId',
    name: 'عميل مبتدئ',
    description: 'اللقب الابتدائي لكل لاعب جديد.',
    price: 0,
    previewValue: 'عميل مبتدئ',
  },
  {
    id: 'tt_master_deception',
    category: 'titleId',
    name: 'ملك الخداع',
    description: 'لقب لمن يتقنون التمويه والنجاة.',
    price: 380,
    previewValue: 'ملك الخداع',
  },
  {
    id: 'tt_genius_detective',
    category: 'titleId',
    name: 'المحقق العبقري',
    description: 'لقب كاشف التناقضات الأول.',
    price: 380,
    previewValue: 'المحقق العبقري',
  },
  {
    id: 'tt_lord_secrets',
    category: 'titleId',
    name: 'سيد الأسرار',
    description: 'لقب حافظ الكلمات والملفات.',
    price: 420,
    previewValue: 'سيد الأسرار',
  },
  {
    id: 'tt_hawk_eye',
    category: 'titleId',
    name: 'عين الصقر',
    description: 'لقب من لا يفلت منه إمبوستر.',
    price: 450,
    previewValue: 'عين الصقر',
  },
  {
    id: 'tt_legend_imposter',
    category: 'titleId',
    name: 'الإمبوستر الأسطوري',
    description: 'لقب نادر لأساطير التسلل.',
    price: 600,
    previewValue: 'الإمبوستر الأسطوري',
  },
];

export const ACHIEVEMENTS_CATALOG: AchievementDef[] = [
  {
    id: 'ach_first_win',
    title: 'أول انتصار',
    description: 'اربح أول جولة لك في السرابتة.',
    rewardCoins: 80,
    rewardXp: 100,
  },
  {
    id: 'ach_hawk_eye',
    title: 'عين الصقر',
    description: 'صوّت بنجاح ضد الإمبوستر 5 مرات.',
    rewardCoins: 180,
    rewardXp: 220,
  },
  {
    id: 'ach_master_deception',
    title: 'ملك الخداع',
    description: 'اربح 3 جولات بصفتك إمبوستر.',
    rewardCoins: 240,
    rewardXp: 300,
  },
  {
    id: 'ach_word_hunter',
    title: 'قناص الكلمات',
    description: 'خمّن الكلمة السرية بنجاح بعد انكشافك كإمبوستر.',
    rewardCoins: 200,
    rewardXp: 250,
  },
  {
    id: 'ach_veteran_10',
    title: 'المحقق المخضرم',
    description: 'العب 10 جولات كاملة.',
    rewardCoins: 150,
    rewardXp: 200,
  },
  {
    id: 'ach_social_squad',
    title: 'فريق الثقة',
    description: 'العب جولة مع صديق في نفس الغرفة.',
    rewardCoins: 120,
    rewardXp: 150,
  },
];

export function computeRankTier(mmr: number): string {
  if (mmr >= 2200) return 'أسطوري';
  if (mmr >= 1800) return 'ماسي';
  if (mmr >= 1500) return 'ذهبي';
  if (mmr >= 1250) return 'فضي';
  return 'برونزي';
}

export function computeLevelFromXp(xp: number): number {
  return Math.max(1, Math.floor(Math.sqrt(xp / 80)) + 1);
}

export function xpForLevel(level: number): number {
  return Math.pow(level - 1, 2) * 80;
}
