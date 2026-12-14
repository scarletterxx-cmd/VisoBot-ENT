import type { PrivateRoom, UserProfile, UserPurchase } from '../db/types.js';
import { formatMinutesTr } from '../utils/time.js';

export interface BadgeEvaluation {
  key: string;
  emoji: string;
  title: string;
  description: string;
  unlocked: boolean;
  progressText: string;
}

export interface BadgeSummary {
  unlocked: BadgeEvaluation[];
  locked: BadgeEvaluation[];
  all: BadgeEvaluation[];
}

export function evaluateUserBadges(params: {
  profile: UserProfile;
  activePurchases?: UserPurchase[];
  activeRoom?: PrivateRoom | null;
}): BadgeSummary {
  const { profile, activePurchases = [], activeRoom = null } = params;
  const hasStarPurchase = activePurchases.some((p) => p.itemKey === 'role_visored_star');
  const hasCustomRepCard = Boolean(
    profile.repCardMessage ||
    profile.repCardImageUrl ||
    profile.repCardImageData ||
    profile.repCardColorHex,
  );
  const hasRoomMilestone = Boolean(activeRoom || profile.roomPreset);

  const all: BadgeEvaluation[] = [
    {
      key: 'rep_1',
      emoji: '⭐',
      title: 'İlk Kıvılcım',
      description: 'Topluluktan ilk Rep takdirini kazan.',
      unlocked: profile.repCount >= 1,
      progressText: `${Math.min(profile.repCount, 1)}/1 Rep`,
    },
    {
      key: 'rep_15',
      emoji: '🌟',
      title: 'Topluluk Gözdesi',
      description: '15 Rep puanına ulaş.',
      unlocked: profile.repCount >= 15,
      progressText: `${Math.min(profile.repCount, 15)}/15 Rep`,
    },
    {
      key: 'rep_50',
      emoji: '👑',
      title: 'Rep Efsanesi',
      description: '50 Rep puanına ulaş.',
      unlocked: profile.repCount >= 50,
      progressText: `${Math.min(profile.repCount, 50)}/50 Rep`,
    },
    {
      key: 'streak_7',
      emoji: '🔥',
      title: 'İstikrarlı',
      description: '7 günlük kesintisiz günlük seri yakala.',
      unlocked: profile.bestStreak >= 7,
      progressText: `${Math.min(profile.bestStreak, 7)}/7 gün`,
    },
    {
      key: 'streak_30',
      emoji: '⚡',
      title: 'Demir İrade',
      description: '30 günlük kesintisiz seri rekoruna ulaş.',
      unlocked: profile.bestStreak >= 30,
      progressText: `${Math.min(profile.bestStreak, 30)}/30 gün`,
    },
    {
      key: 'voice_10h',
      emoji: '🎙️',
      title: 'Ses Tutkunu',
      description: 'Ses kanallarında toplam 10 saat geçir.',
      unlocked: profile.voiceMinutes >= 600,
      progressText: `${formatMinutesTr(Math.min(profile.voiceMinutes, 600))} / 10 sa`,
    },
    {
      key: 'voice_50h',
      emoji: '🎧',
      title: 'Loca Müdavimi',
      description: 'Ses kanallarında toplam 50 saat geçir.',
      unlocked: profile.voiceMinutes >= 3000,
      progressText: `${formatMinutesTr(Math.min(profile.voiceMinutes, 3000))} / 50 sa`,
    },
    {
      key: 'voice_100h',
      emoji: '🌌',
      title: 'Ses Efsanesi',
      description: 'Ses kanallarında toplam 100 saat geçir.',
      unlocked: profile.voiceMinutes >= 6000,
      progressText: `${formatMinutesTr(Math.min(profile.voiceMinutes, 6000))} / 100 sa`,
    },
    {
      key: 'vp_500',
      emoji: '💎',
      title: 'VisoZengini',
      description: 'Hesabında 500 VisoPuan biriktir.',
      unlocked: profile.visoPoints >= 500,
      progressText: `${Math.min(profile.visoPoints, 500)}/500 VP`,
    },
    {
      key: 'visored_star',
      emoji: '✨',
      title: 'Visored Star',
      description: 'Visored Star ayrıcalığına ulaş veya 1000 VP biriktir.',
      unlocked: hasStarPurchase || profile.visoPoints >= 1000,
      progressText: hasStarPurchase ? 'Aktif' : `${Math.min(profile.visoPoints, 1000)}/1000 VP`,
    },
    {
      key: 'rep_artist',
      emoji: '🎨',
      title: 'Kart Sanatçısı',
      description: 'Kendi Rep Kartını mesaj, renk veya fotoğrafla özelleştir.',
      unlocked: hasCustomRepCard,
      progressText: hasCustomRepCard ? 'Özelleştirildi' : '/rep-kart ayarla',
    },
    {
      key: 'room_owner',
      emoji: '🏠',
      title: 'Loca Sahibi',
      description: 'Kendine ait bir özel ses locası kirala.',
      unlocked: hasRoomMilestone,
      progressText: hasRoomMilestone ? 'Tamamlandı' : '/oda aç',
    },
  ];

  return {
    unlocked: all.filter((b) => b.unlocked),
    locked: all.filter((b) => !b.unlocked),
    all,
  };
}
