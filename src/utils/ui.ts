import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
  type MessageMentionOptions,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
  ThumbnailBuilder,
} from 'discord.js';
import {
  ECONOMY_CONFIG,
  getNextRepRank,
  getRepRank,
  REP_TAGS,
  type RepTagKey,
} from '../config/economy.js';
import type {
  GuildSettings,
  LeaderboardCategory,
  LeaderboardEntry,
  PointTransactionEntry,
  RepLogEntry,
  UserProfile,
} from '../services/engagementService.js';
import { formatDurationTr, formatMinutesTr } from './time.js';

export const UI_COLORS = {
  brand: 0x5865f2,
  gold: 0xf1c40f,
  emerald: 0x2ecc71,
  amber: 0xe67e22,
  rose: 0xe74c3c,
  cyan: 0x00b8d9,
  purple: 0x9b59b6,
} as const;

export function v2Payload(
  container: ContainerBuilder,
  ephemeral = false,
  options?: { allowNotifications?: boolean },
) {
  return {
    components: [container],
    flags: ephemeral
      ? MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral
      : options?.allowNotifications
        ? MessageFlags.IsComponentsV2
        : MessageFlags.IsComponentsV2 | MessageFlags.SuppressNotifications,
    allowedMentions: {
      parse: [],
      users: [],
      roles: [],
      repliedUser: false,
    } as MessageMentionOptions,
  };
}

function separator(divider = true): SeparatorBuilder {
  return new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(divider);
}

export function buildInfoCard(options: {
  title: string;
  description: string;
  color?: number;
  footer?: string;
}): ContainerBuilder {
  const container = new ContainerBuilder()
    .setAccentColor(options.color ?? UI_COLORS.brand)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`### ${options.title}`))
    .addSeparatorComponents(separator())
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(options.description));

  if (options.footer) {
    container
      .addSeparatorComponents(separator(false))
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(`-# ${options.footer}`));
  }

  return container;
}

export function buildProgressBar(current: number, total: number, length = 7): string {
  const safeTotal = Math.max(1, total);
  const clamped = Math.max(0, Math.min(safeTotal, current));
  const filled = Math.round((clamped / safeTotal) * length);
  return `${'🟩'.repeat(filled)}${'⬛'.repeat(Math.max(0, length - filled))}`;
}

export interface BuildRepCardParams {
  fromUserId: string;
  toUserId: string;
  toDisplayName?: string;
  toAvatarUrl?: string;
  awardedPoints: number;
  recipientRepCount: number;
  recipientVisoPoints: number;
  reason: string | null;
  tag?: RepTagKey | null;
  repCardMessage?: string | null;
  repCardImageUrl?: string | null;
  repCardImageData?: string | null;
  repCardColorHex?: string | null;
  sourceLabel?: string;
  includeProfileButton?: boolean;
  isPreview?: boolean;
}

function resolveAccentColorHex(hex: string | null | undefined, fallback: number): number {
  if (!hex) return fallback;
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return fallback;
  return Number.parseInt(clean, 16);
}

const DATA_URI_PATTERN = /^data:image\/(png|jpe?g|gif|webp);base64,([A-Za-z0-9+/=]+)$/i;

function resolveRepCardMedia(params: BuildRepCardParams): {
  galleryUrl: string | null;
  attachment: AttachmentBuilder | null;
  hasCustomImage: boolean;
} {
  if (params.repCardImageData) {
    const match = DATA_URI_PATTERN.exec(params.repCardImageData);
    if (match?.[1] && match[2]) {
      const ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
      const fileName = `rep-card.${ext}`;
      const attachment = new AttachmentBuilder(Buffer.from(match[2], 'base64'), {
        name: fileName,
      });
      return {
        galleryUrl: `attachment://${fileName}`,
        attachment,
        hasCustomImage: true,
      };
    }
  }

  if (params.repCardImageUrl) {
    return {
      galleryUrl: params.repCardImageUrl,
      attachment: null,
      hasCustomImage: true,
    };
  }

  if (params.toAvatarUrl) {
    return {
      galleryUrl: params.toAvatarUrl,
      attachment: null,
      hasCustomImage: false,
    };
  }

  return { galleryUrl: null, attachment: null, hasCustomImage: false };
}

export function buildRepCard(
  params: BuildRepCardParams & { resolvedGalleryUrl?: string | null; hasCustomImage?: boolean },
): ContainerBuilder {
  const rank = getRepRank(params.recipientRepCount);
  const tagMeta = params.tag ? REP_TAGS[params.tag] : null;
  const galleryUrl =
    params.resolvedGalleryUrl !== undefined
      ? params.resolvedGalleryUrl
      : (params.repCardImageUrl ?? params.toAvatarUrl ?? null);
  const hasCustomImage =
    params.hasCustomImage !== undefined
      ? params.hasCustomImage
      : Boolean(params.repCardImageUrl || params.repCardImageData);

  const headerLines = params.isPreview
    ? [
        `## 🎨 Rep Kartı Önizlemesi`,
        `<@${params.toUserId}> üyesinin rep aldığında görünecek özel kartı:`,
      ]
    : [
        `## ⭐ Rep Kazandırıldı!`,
        `<@${params.toUserId}>, <@${params.fromUserId}> tarafından takdir edildi!`,
      ];

  const container = new ContainerBuilder().setAccentColor(
    resolveAccentColorHex(params.repCardColorHex, UI_COLORS.gold),
  );

  if (params.toAvatarUrl && hasCustomImage) {
    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(headerLines.join('\n')))
        .setThumbnailAccessory(new ThumbnailBuilder().setURL(params.toAvatarUrl)),
    );
  } else {
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(headerLines.join('\n')));
  }

  container.addSeparatorComponents(separator());

  const statsLines = params.isPreview
    ? [
        `> **Rütbe:** ${rank.emoji} **${rank.title}**`,
        `> **Mevcut Bakiye:** ⭐ \`${params.recipientRepCount} Rep\`  •  💎 \`${params.recipientVisoPoints} ${ECONOMY_CONFIG.currencyName}\``,
      ]
    : [
        `> **Kazanılan:** \`+1 Rep\`  •  \`+${params.awardedPoints} ${ECONOMY_CONFIG.currencyName}\``,
        `> **Rütbe:** ${rank.emoji} **${rank.title}**`,
        `> **Yeni Bakiye:** ⭐ \`${params.recipientRepCount} Rep\`  •  💎 \`${params.recipientVisoPoints} ${ECONOMY_CONFIG.currencyName}\``,
      ];

  if (tagMeta) {
    statsLines.push(`> **Kategori:** ${tagMeta.emoji} ${tagMeta.label}`);
  }
  if (params.reason) {
    statsLines.push(`> **Sebep:** *${params.reason}*`);
  }

  container.addTextDisplayComponents(new TextDisplayBuilder().setContent(statsLines.join('\n')));
  container.addSeparatorComponents(separator());

  const cardOwnerLabel = params.toDisplayName ? `${params.toDisplayName} • ` : '';
  const customMessageText = params.repCardMessage
    ? `> 💬 *"${params.repCardMessage}"*`
    : `-# Henüz özel mesaj eklenmemiş — \`/rep-kart ayarla\` ile fotoğraf ve mesaj ekleyebilirsin.`;

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(`**🎴 ${cardOwnerLabel}Rep Kartı**\n${customMessageText}`),
  );

  if (galleryUrl) {
    container.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(galleryUrl)),
    );
  }

  if (params.includeProfileButton) {
    container.addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`profil:${params.toUserId}:preview`)
          .setLabel('Profili Gör')
          .setEmoji('👤')
          .setStyle(ButtonStyle.Secondary),
      ),
    );
  }

  if (params.sourceLabel) {
    container
      .addSeparatorComponents(separator(false))
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(`-# ${params.sourceLabel}`));
  }

  return container;
}

export function buildRepCardPayload(params: BuildRepCardParams, ephemeral = false) {
  const media = resolveRepCardMedia(params);
  const card = buildRepCard({
    ...params,
    resolvedGalleryUrl: media.galleryUrl,
    hasCustomImage: media.hasCustomImage,
  });

  return {
    ...v2Payload(card, ephemeral),
    ...(media.attachment ? { files: [media.attachment] } : {}),
  };
}

export function buildDailyCard(params: {
  userId: string;
  displayName?: string;
  avatarUrl?: string;
  basePoints: number;
  milestoneBonus: number;
  totalAwarded: number;
  newStreak: number;
  bestStreak: number;
  totalVisoPoints: number;
  dailyReminderOptIn?: boolean;
}): ContainerBuilder {
  const interval = ECONOMY_CONFIG.daily.milestoneIntervalDays;
  const cycleProgress = params.newStreak % interval === 0 ? interval : params.newStreak % interval;
  const daysRemaining = interval - cycleProgress;
  const progressBar = buildProgressBar(cycleProgress, interval, interval);
  const starPrice = ECONOMY_CONFIG.shop.defaultSpecialRolePrice;
  const starBar = buildProgressBar(Math.min(params.totalVisoPoints, starPrice), starPrice, 8);
  const starStatus =
    params.totalVisoPoints >= starPrice
      ? '✅ Visored Star alınabilir!'
      : `${starPrice - params.totalVisoPoints} VP kaldı`;
  const ownerLabel = params.displayName ? `**${params.displayName}**` : `<@${params.userId}>`;

  const headerText = [
    `## 🔥 Günlük Ödül Alındı!`,
    `${ownerLabel} bugünkü serisini devam ettirdi.`,
  ].join('\n');

  const container = new ContainerBuilder().setAccentColor(
    params.milestoneBonus > 0 ? UI_COLORS.gold : UI_COLORS.emerald,
  );

  if (params.avatarUrl) {
    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(headerText))
        .setThumbnailAccessory(new ThumbnailBuilder().setURL(params.avatarUrl)),
    );
  } else {
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(headerText));
  }

  container.addSeparatorComponents(separator());

  const rewardLines = [
    `> **Günlük Kazanç:** \`+${params.basePoints} ${ECONOMY_CONFIG.currencyName}\``,
  ];
  if (params.milestoneBonus > 0) {
    rewardLines.push(
      `> **🎉 ${params.newStreak}. Gün Dönüm Noktası Bonusu:** \`+${params.milestoneBonus} ${ECONOMY_CONFIG.currencyName}\``,
    );
  }
  rewardLines.push(
    `> **Toplam Kazanç:** **+${params.totalAwarded} ${ECONOMY_CONFIG.currencyName}**`,
    `> **Toplam Bakiye:** 💎 \`${params.totalVisoPoints} ${ECONOMY_CONFIG.currencyName}\``,
  );

  container
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(rewardLines.join('\n')))
    .addSeparatorComponents(separator(false))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `**Seri İlerlemesi:** \`${params.newStreak} gün\` (En İyi: \`${params.bestStreak} gün\`)`,
          `${progressBar}  \`${cycleProgress}/${interval}\``,
          `**🌟 Visored Star Hedefi:** ${starBar}  \`${params.totalVisoPoints}/${starPrice} VP\` *(${starStatus})*`,
          daysRemaining === 0
            ? `-# 🌟 ${interval} günlük bonus açıldı! Yarın yeni döngü başlıyor.`
            : `-# 🎯 Sonraki +${ECONOMY_CONFIG.daily.milestoneBonusPoints} ${ECONOMY_CONFIG.currencyName} bonusuna **${daysRemaining} gün** kaldı.`,
        ].join('\n'),
      ),
    )
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId('quick:shop')
          .setLabel('Mağazayı Aç')
          .setEmoji('🛒')
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId('quick:vibe')
          .setLabel('Günün Vibe Check’i')
          .setEmoji('🌡️')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId('daily:toggle_reminder')
          .setLabel(
            params.dailyReminderOptIn ? 'Seri Hatırlatıcı: Açık' : 'Seri Hatırlatıcı: Kapalı',
          )
          .setEmoji('🔔')
          .setStyle(params.dailyReminderOptIn ? ButtonStyle.Success : ButtonStyle.Secondary),
      ),
    );

  return container;
}

export function buildDailyAlreadyClaimedCard(params: {
  streakCount: number;
  remainingMs: number;
  remainingLabel: string;
  dailyReminderOptIn?: boolean;
}): ContainerBuilder {
  const readyUnix = Math.floor((Date.now() + params.remainingMs) / 1000);
  return new ContainerBuilder()
    .setAccentColor(UI_COLORS.amber)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent('## ⏳ Bugünkü Ödül Alındı'))
    .addSeparatorComponents(separator())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `Bugünkü **+${ECONOMY_CONFIG.daily.basePoints} ${ECONOMY_CONFIG.currencyName}** ödülünü zaten aldın!`,
          `> 🔥 **Mevcut Serin:** \`${params.streakCount} gün\``,
          `> 🕒 **Sonraki Ödül:** <t:${readyUnix}:R> *(${params.remainingLabel})*`,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(separator(false))
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId('quick:shop')
          .setLabel('Mağazayı Aç')
          .setEmoji('🛒')
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId('quick:vibe')
          .setLabel("Günün Vibe Check'i")
          .setEmoji('🌡️')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId('daily:toggle_reminder')
          .setLabel(
            params.dailyReminderOptIn ? 'Seri Hatırlatıcı: Açık' : 'Seri Hatırlatıcı: Kapalı',
          )
          .setEmoji('🔔')
          .setStyle(params.dailyReminderOptIn ? ButtonStyle.Success : ButtonStyle.Secondary),
      ),
    );
}

function getRankAccentColor(repCount: number): number {
  if (repCount >= 75) return UI_COLORS.purple;
  if (repCount >= 35) return UI_COLORS.gold;
  if (repCount >= 15) return UI_COLORS.brand;
  if (repCount >= 5) return UI_COLORS.cyan;
  return UI_COLORS.emerald;
}

export type PointsFilter = 'all' | 'in' | 'out';

export function buildProfileCard(params: {
  username: string;
  avatarUrl: string;
  profile: UserProfile;
  recentReps: RepLogEntry[];
  recentTransactions: PointTransactionEntry[];
  tagCounts: Partial<Record<RepTagKey, number>>;
  activeTab: 'reps' | 'points';
  displayNames?: Record<string, string>;
  repCooldownInfo?: string;
  badgeRibbon?: string;
  activePerksLines?: string[];
  pointsFilter?: PointsFilter;
  pointsPage?: number;
}): ContainerBuilder {
  const rank = getRepRank(params.profile.repCount);
  const nextRank = getNextRepRank(params.profile.repCount);
  const interval = ECONOMY_CONFIG.daily.milestoneIntervalDays;
  const cycleDay =
    params.profile.streakCount === 0
      ? 0
      : params.profile.streakCount % interval === 0
        ? interval
        : params.profile.streakCount % interval;

  const rankProgressLine = nextRank
    ? (() => {
        const span = Math.max(1, nextRank.minRep - rank.minRep);
        const progress = Math.max(0, params.profile.repCount - rank.minRep);
        const remaining = Math.max(0, nextRank.minRep - params.profile.repCount);
        return [
          `**Rütbe İlerlemesi:** ${rank.emoji} ${rank.title}  →  ${nextRank.emoji} ${nextRank.title}`,
          `${buildProgressBar(progress, span, 8)}  \`${params.profile.repCount}/${nextRank.minRep} Rep\` *(${remaining} kaldı)*`,
        ].join('\n');
      })()
    : `**Rütbe İlerlemesi:** ✨ **Maksimum Rütbe!** *(Topluluk Efsanesi)*`;

  const headerLines = [
    `## ${rank.emoji} ${params.username}`,
    `**${rank.title}**`,
    rankProgressLine,
  ];

  const starTarget = ECONOMY_CONFIG.shop.defaultSpecialRolePrice;
  const starBar = buildProgressBar(Math.min(params.profile.visoPoints, starTarget), starTarget, 8);
  const starNote =
    params.profile.visoPoints >= starTarget
      ? '✅ Alınabilir!'
      : `${starTarget - params.profile.visoPoints} VP kaldı`;

  const statsLines = [
    `> ⭐ **Rep:** \`${params.profile.repCount}\`   •   💎 **${ECONOMY_CONFIG.currencyName}:** \`${params.profile.visoPoints}\``,
    `> 🌟 **Visored Star Hedefi:** ${starBar}  \`${params.profile.visoPoints}/${starTarget} VP\` *(${starNote})*`,
    `> 🎙️ **Ses Aktifliği:** \`${formatMinutesTr(params.profile.voiceMinutes)}\``,
    `> 🔥 **Günlük Seri:** \`${params.profile.streakCount} gün\`  *(En iyi: \`${params.profile.bestStreak} gün\`)*`,
    `> 🎯 **${interval} Günlük Bonus:** ${buildProgressBar(cycleDay, interval, interval)}  \`${cycleDay}/${interval}\``,
  ];

  if (params.repCooldownInfo) {
    statsLines.push(`> ⏱️ **Rep Verme Hakkı:** ${params.repCooldownInfo}`);
  }

  const tagSummary = (Object.keys(REP_TAGS) as RepTagKey[])
    .map((key) => {
      const count = params.tagCounts[key] ?? 0;
      return count > 0 ? `${REP_TAGS[key].emoji} ${REP_TAGS[key].label} \`${count}\`` : null;
    })
    .filter((v): v is string => v !== null)
    .join('  •  ');

  if (tagSummary) {
    statsLines.push(`> 🏅 **Takdir Rozetleri:** ${tagSummary}`);
  }

  if (params.badgeRibbon) {
    statsLines.push(`> 🎖️ **Başarım Rozetleri:** ${params.badgeRibbon}`);
  }

  if (params.activePerksLines && params.activePerksLines.length > 0) {
    statsLines.push(`> 🎟️ **Aktif Ayrıcalıklar:** ${params.activePerksLines.join('  •  ')}`);
  }

  if (params.profile.repCardMessage) {
    statsLines.push(`> 💬 *"${params.profile.repCardMessage}"*`);
  }

  const container = new ContainerBuilder()
    .setAccentColor(getRankAccentColor(params.profile.repCount))
    .addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(headerLines.join('\n')))
        .setThumbnailAccessory(new ThumbnailBuilder().setURL(params.avatarUrl)),
    )
    .addSeparatorComponents(separator())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`**📊 Profil Özeti**\n${statsLines.join('\n')}`),
    )
    .addSeparatorComponents(separator());

  if (params.activeTab === 'reps') {
    const repLines =
      params.recentReps.length > 0
        ? params.recentReps.map((entry) => {
            const unix = Math.floor(entry.createdAt / 1000);
            const tagBadge = entry.tag ? `${REP_TAGS[entry.tag].emoji} ` : '⭐ ';
            const reasonText = entry.reason ? ` — *${entry.reason}*` : '';
            const giverLabel = params.displayNames?.[entry.fromUserId]
              ? `**${params.displayNames[entry.fromUserId]}**`
              : `Üye (${entry.fromUserId.slice(-4)})`;
            return `> ${tagBadge}${giverLabel} • <t:${unix}:R>${reasonText}`;
          })
        : ['-# Henüz rep alınmamış. Sohbette yardım ederek veya `/rep` ile kazanabilirsin!'];

    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`**📋 Son Alınan Repler**\n${repLines.join('\n')}`),
    );
  } else {
    const filter: PointsFilter = params.pointsFilter ?? 'all';
    const filtered = params.recentTransactions.filter((tx) => {
      if (filter === 'in') return tx.amount > 0;
      if (filter === 'out') return tx.amount < 0;
      return true;
    });
    const pageSize = 6;
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    const currentPage = Math.max(0, Math.min(params.pointsPage ?? 0, totalPages - 1));
    const pageItems = filtered.slice(currentPage * pageSize, (currentPage + 1) * pageSize);

    const filterBadge =
      filter === 'in' ? '🟢 Sadece Gelir' : filter === 'out' ? '🔴 Sadece Gider' : '📊 Tümü';
    const txLines =
      pageItems.length > 0
        ? pageItems.map((tx) => {
            const unix = Math.floor(tx.createdAt / 1000);
            const icon = tx.amount >= 0 ? '🟢' : '🔴';
            const sign = tx.amount >= 0 ? `+${tx.amount}` : `${tx.amount}`;
            return `> ${icon} \`${sign} ${ECONOMY_CONFIG.currencyName}\` — ${formatTransactionReason(tx.reason, params.displayNames)} • <t:${unix}:R>`;
          })
        : [`-# Bu filtrede ${ECONOMY_CONFIG.currencyName} hareketi bulunamadı.`];

    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `**💎 ${ECONOMY_CONFIG.currencyName} Hareketleri** *(${filterBadge} • Sayfa ${currentPage + 1}/${totalPages})*\n${txLines.join('\n')}`,
      ),
    );

    const nextFilter: PointsFilter = filter === 'all' ? 'in' : filter === 'in' ? 'out' : 'all';
    const filterBtnLabel =
      filter === 'all' ? 'Filtre: Tümü' : filter === 'in' ? 'Filtre: Gelir' : 'Filtre: Gider';

    container.addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(
            `profil:${params.profile.userId}:points:${filter}:${Math.max(0, currentPage - 1)}:prev`,
          )
          .setLabel('Önceki')
          .setEmoji('◀️')
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(currentPage <= 0),
        new ButtonBuilder()
          .setCustomId(`profil:${params.profile.userId}:points:${nextFilter}:0:filter`)
          .setLabel(filterBtnLabel)
          .setEmoji('🔍')
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(
            `profil:${params.profile.userId}:points:${filter}:${Math.min(totalPages - 1, currentPage + 1)}:next`,
          )
          .setLabel('Sonraki')
          .setEmoji('▶️')
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(currentPage >= totalPages - 1),
      ),
    );
  }

  container
    .addSeparatorComponents(separator(false))
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`profil:${params.profile.userId}:reps`)
          .setLabel('Son Repler')
          .setEmoji('📋')
          .setStyle(params.activeTab === 'reps' ? ButtonStyle.Primary : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`profil:${params.profile.userId}:points`)
          .setLabel('Puan Geçmişi')
          .setEmoji('💎')
          .setStyle(params.activeTab === 'points' ? ButtonStyle.Primary : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId('quick:shop')
          .setLabel('Mağaza')
          .setEmoji('🛒')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId('haftalik:mystats')
          .setLabel('Haftalık Karnem')
          .setEmoji('📊')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId('quick:repcard_modal')
          .setLabel('Rep Kartım')
          .setEmoji('🎨')
          .setStyle(ButtonStyle.Secondary),
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '-# 💡 `🎨 Rep Kartım` ile kart mesajını anında düzenleyebilir, fotoğraf için `/rep-kart ayarla` kullanabilirsin.',
      ),
    );

  return container;
}

function formatTransactionReason(reason: string, displayNames?: Record<string, string>): string {
  if (reason.startsWith('rep_received:')) {
    const giverId = reason.slice('rep_received:'.length);
    const label = displayNames?.[giverId] ? `**${displayNames[giverId]}**` : `<@${giverId}>`;
    return `${label} tarafından Rep`;
  }
  if (reason.startsWith('daily_streak:')) {
    const streak = reason.slice('daily_streak:'.length);
    return `Günlük Ödül (${streak}. gün)`;
  }
  if (reason === 'happy_hour') {
    return 'Tatlı Saat Etkinliği';
  }
  if (reason === 'voice_activity') {
    return 'Ses Kanalı Aktifliği';
  }
  if (reason === 'voice_happy_hour') {
    return 'Ses Happy Hour Etkinliği';
  }
  if (reason === 'number_guess') {
    return 'Sayı Tahmini Etkinliği';
  }
  if (reason === 'event_kelime') {
    return 'Kelime Karıştırma Etkinliği';
  }
  if (reason === 'event_matematik') {
    return 'Hızlı Matematik Etkinliği';
  }
  if (reason === 'event_bilgi') {
    return 'Bilgi Yarışması Etkinliği';
  }
  if (reason === 'event_combo') {
    return '🔥 Etkinlik Galibiyet Serisi Bonusu';
  }
  if (reason === 'server_boost') {
    return 'Sunucu Boost Ödülü';
  }
  if (reason === 'starboard') {
    return 'Starboard (Efsane Anlar) Ödülü';
  }
  if (reason === 'gazette_featured') {
    return '🗞️ VisoGazete Baskı Ödülü';
  }
  if (reason === 'vibe_check') {
    return '🌡️ Akşam Vibe Check Katılımı';
  }
  if (reason === 'blind_buddy') {
    return '🤝 Haftalık Eşleşme Görevi Ödülü';
  }
  if (reason === 'wordle_win') {
    return '🟩 Günlük Türkçe Wordle';
  }
  if (reason.startsWith('weekly_champion:')) {
    const cat = reason.slice('weekly_champion:'.length);
    const labelMap: Record<string, string> = {
      messages: 'Haftanın Mesaj Şampiyonu',
      voiceMinutes: 'Haftanın Ses Şampiyonu',
      repCount: 'Haftanın Rep Şampiyonu',
      eventWins: 'Haftanın Etkinlik Şampiyonu',
    };
    return labelMap[cat] ?? 'Haftanın Yıldızı Ödülü';
  }
  if (reason.startsWith('shop_purchase:')) {
    return `Mağaza Alışverişi (${reason.slice('shop_purchase:'.length)})`;
  }
  if (reason.startsWith('shop_refund:')) {
    return 'Mağaza İadesi';
  }
  return reason;
}

const LEADERBOARD_META: Record<
  LeaderboardCategory,
  {
    title: string;
    subtitle: string;
    color: number;
    formatValue: (e: LeaderboardEntry) => string;
  }
> = {
  rep: {
    title: '⭐ Rep Sıralaması',
    subtitle: 'Toplulukta en çok takdir edilen ve güven kazanan üyeler',
    color: UI_COLORS.gold,
    formatValue: (e) => {
      const rank = getRepRank(e.repCount);
      return `\`${e.repCount} Rep\` • ${rank.emoji} ${rank.title}`;
    },
  },
  visopuan: {
    title: `💎 ${ECONOMY_CONFIG.currencyName} Sıralaması`,
    subtitle: `Sunucunun en zengin ${ECONOMY_CONFIG.currencyName} bakiyesine sahip üyeleri`,
    color: UI_COLORS.cyan,
    formatValue: (e) => `\`${e.visoPoints} ${ECONOMY_CONFIG.currencyName}\``,
  },
  seri: {
    title: '🔥 Günlük Seri Sıralaması',
    subtitle: 'Günlük ödülünü aksatmadan en uzun seriyi koruyan üyeler',
    color: UI_COLORS.amber,
    formatValue: (e) => `\`${e.streakCount} gün\` *(En iyi: ${e.bestStreak})*`,
  },
  ses: {
    title: '🎙️ Ses Aktifliği Sıralaması',
    subtitle: 'Ses kanallarında en çok aktif vakit geçiren üyeler',
    color: UI_COLORS.purple,
    formatValue: (e) => `\`${formatMinutesTr(e.voiceMinutes)}\``,
  },
};

const MEDALS = ['🥇', '🥈', '🥉'];

export interface LeaderboardCardOptions {
  leaderAvatarUrl?: string;
  viewerUserId?: string;
  guildName?: string;
  displayNames?: Record<string, string>;
  viewerRank?: { rank: number; entry: LeaderboardEntry } | null;
}

export function buildLeaderboardCard(
  category: LeaderboardCategory,
  entries: LeaderboardEntry[],
  options: LeaderboardCardOptions = {},
): ContainerBuilder {
  const meta = LEADERBOARD_META[category];
  const headerLines = [
    `## 🏆 ${meta.title}`,
    options.guildName ? `**${options.guildName}** • ${meta.subtitle}` : meta.subtitle,
  ];
  const formatName = (userId: string) =>
    `**${options.displayNames?.[userId] ?? `Üye (${userId.slice(-4)})`}**`;

  const container = new ContainerBuilder().setAccentColor(meta.color);

  if (options.leaderAvatarUrl && entries.length > 0) {
    const leader = entries[0]!;
    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            [
              ...headerLines,
              `👑 **Lider:** ${formatName(leader.userId)} — ${meta.formatValue(leader)}`,
            ].join('\n'),
          ),
        )
        .setThumbnailAccessory(new ThumbnailBuilder().setURL(options.leaderAvatarUrl)),
    );
  } else {
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(headerLines.join('\n')));
  }

  container.addSeparatorComponents(separator());

  if (entries.length === 0) {
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        'Henüz sıralamaya girecek veri yok. Sohbete veya ses kanallarına katılıp `/günlük` veya `/rep` ile başla!',
      ),
    );
  } else {
    const podium = entries.slice(0, 3);
    const rest = entries.slice(3);

    const formatRow = (entry: LeaderboardEntry, idx: number, isPodium: boolean) => {
      const badge = isPodium
        ? (MEDALS[idx] ?? `\`#${idx + 1}\``)
        : `\`#${String(idx + 1).padStart(2, '0')}\``;
      const isViewer = options.viewerUserId && entry.userId === options.viewerUserId;
      const viewerTag = isViewer ? '  ◀️ **Sen**' : '';
      const prefix = isPodium ? '> ' : '';
      return `${prefix}${badge} ${formatName(entry.userId)} — ${meta.formatValue(entry)}${viewerTag}`;
    };

    const podiumBlock = `**👑 Podyum • İlk 3**\n${podium.map((e, i) => formatRow(e, i, true)).join('\n')}`;
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(podiumBlock));

    if (rest.length > 0) {
      container
        .addSeparatorComponents(separator(false))
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            `**📊 İlk 10 Listesi**\n${rest.map((e, i) => formatRow(e, i + 3, false)).join('\n')}`,
          ),
        );
    }

    const viewerInTop =
      options.viewerUserId !== undefined && entries.some((e) => e.userId === options.viewerUserId);
    if (!viewerInTop && options.viewerRank) {
      container
        .addSeparatorComponents(separator(false))
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            `> 📍 **Senin Sıran:** \`#${options.viewerRank.rank}\` — ${meta.formatValue(options.viewerRank.entry)}`,
          ),
        );
    }
  }

  container
    .addSeparatorComponents(separator(false))
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId('siralama:rep')
          .setLabel('Rep')
          .setEmoji('⭐')
          .setStyle(category === 'rep' ? ButtonStyle.Primary : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId('siralama:visopuan')
          .setLabel(ECONOMY_CONFIG.currencyName)
          .setEmoji('💎')
          .setStyle(category === 'visopuan' ? ButtonStyle.Primary : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId('siralama:seri')
          .setLabel('Günlük Seri')
          .setEmoji('🔥')
          .setStyle(category === 'seri' ? ButtonStyle.Primary : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId('siralama:ses')
          .setLabel('Ses Süresi')
          .setEmoji('🎙️')
          .setStyle(category === 'ses' ? ButtonStyle.Primary : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`siralama:${category}:refresh`)
          .setLabel('Yenile')
          .setEmoji('🔄')
          .setStyle(ButtonStyle.Secondary),
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '-# 💡 Aşağıdaki butonlarla kategoriler arasında geçiş yapabilir, `/profil` ile kendi detaylarına bakabilirsin.',
      ),
    );

  return container;
}

export function buildHappyHourStartCard(params: {
  endsAtMs: number;
  rewardPoints: number;
  triggerCount: number;
}): ContainerBuilder {
  const endsUnix = Math.floor(params.endsAtMs / 1000);
  return new ContainerBuilder()
    .setAccentColor(UI_COLORS.purple)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `## 🍬 TATLI SAAT BAŞLADI!`,
          `Bu dakikada **${params.triggerCount} farklı kişi** sohbeti canlandırdı!`,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(separator())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `> 💎 **Ödül:** Bu kanalda mesaj atan her üye **+${params.rewardPoints} ${ECONOMY_CONFIG.currencyName}** kazanır!`,
          `> ⏳ **Bitiş:** <t:${endsUnix}:R> (**1 dakika** sürecek)`,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(separator(false))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent('-# Her üye etkinlik boyunca ödülü 1 kez alabilir.'),
    );
}

export function buildHappyHourEndCard(params: {
  winnerIds: string[];
  rewardPoints: number;
}): ContainerBuilder {
  const totalDistributed = params.winnerIds.length * params.rewardPoints;
  const winnerList =
    params.winnerIds.length > 0
      ? params.winnerIds.map((id) => `<@${id}>`).join(', ')
      : 'Bu turda kimse mesaj atmadı.';

  return new ContainerBuilder()
    .setAccentColor(UI_COLORS.amber)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`## ⏰ Tatlı Saat Sona Erdi!`))
    .addSeparatorComponents(separator())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `> 👥 **Kazananlar (${params.winnerIds.length} kişi):** ${winnerList}`,
          `> 💎 **Dağıtılan Toplam:** \`+${totalDistributed} ${ECONOMY_CONFIG.currencyName}\``,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(separator(false))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '-# Sohbeti aktif tutun; aynı dakikada 3 farklı kişi yazarsa her dakika %8 şansla yeniden başlar!',
      ),
    );
}

export function buildRepConfigCard(settings: GuildSettings): ContainerBuilder {
  const logChannelText = settings.repLogChannelId
    ? `<#${settings.repLogChannelId}>`
    : '`Ayarlı değil`';

  return new ContainerBuilder()
    .setAccentColor(UI_COLORS.brand)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `## ⚙️ Rep & Etkinlik Ayarları`,
          `Bu sunucu için özelleştirilmiş topluluk kuralları:`,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(separator())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `> ⏱️ **Genel Rep Bekleme:** \`${formatDurationTr(settings.repGiverCooldownMs)}\``,
          `> 🔁 **Aynı Kişiye Bekleme:** \`${formatDurationTr(settings.repTargetCooldownMs)}\``,
          `> 💎 **Rep Başına Ödül:** \`+${settings.repRewardPoints} ${ECONOMY_CONFIG.currencyName}\``,
          `> 💬 **Yanıtla Rep (+1 / +rep / teşekkür):** ${settings.replyRepEnabled ? '✅ Açık' : '❌ Kapalı'}`,
          `> ${settings.repReactionEmoji} **Yanıt Tepki Emojisi:** ${settings.repReactionEmoji}`,
          `> 📜 **Rep Log Kanalı:** ${logChannelText}`,
          `> 🍬 **Tatlı Saat Etkinliği:** ${settings.happyHourEnabled ? '✅ Açık' : '❌ Kapalı'}`,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(separator(false))
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId('repayar:toggle_reply')
          .setLabel(settings.replyRepEnabled ? 'Yanıtla Rep: Açık' : 'Yanıtla Rep: Kapalı')
          .setEmoji('💬')
          .setStyle(settings.replyRepEnabled ? ButtonStyle.Success : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId('repayar:toggle_happy')
          .setLabel(settings.happyHourEnabled ? 'Tatlı Saat: Açık' : 'Tatlı Saat: Kapalı')
          .setEmoji('🍬')
          .setStyle(settings.happyHourEnabled ? ButtonStyle.Success : ButtonStyle.Secondary),
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '-# Süre, ödül, emoji ve log kanalı için `/rep-ayar bekleme`, `/rep-ayar ödül`, `/rep-ayar kanal` komutlarını kullan.',
      ),
    );
}
