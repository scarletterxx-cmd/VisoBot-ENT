import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
} from 'discord.js';
import { ECONOMY_CONFIG } from '../config/economy.js';
import type { WeeklyUserStats } from '../db/types.js';
import type { GuildSettings } from '../services/engagementService.js';
import type { WeeklyStandings } from '../services/weeklyChampionsService.js';
import { formatMinutesTr } from './time.js';
import { UI_COLORS } from './ui.js';

function sep(divider = true): SeparatorBuilder {
  return new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(divider);
}

const MEDALS = ['🥇', '🥈', '🥉'];

function formatCategoryBlock(
  title: string,
  entries: WeeklyUserStats[],
  formatMetric: (entry: WeeklyUserStats) => string,
  displayNames?: Record<string, string>,
): string {
  if (entries.length === 0) {
    return `**${title}**\n> -# Bu hafta henüz kayıt yok.`;
  }

  const rows = entries.map((entry, idx) => {
    const medal = MEDALS[idx] ?? `\`#${idx + 1}\``;
    const prefix = idx === 0 ? '> 👑 ' : '> ';
    const userLabel = displayNames?.[entry.userId]
      ? `**${displayNames[entry.userId]}**`
      : `<@${entry.userId}>`;
    return `${prefix}${medal} ${userLabel} — ${formatMetric(entry)}`;
  });

  return `**${title}**\n${rows.join('\n')}`;
}

export function buildWeeklyChampionsCard(params: {
  standings: WeeklyStandings;
  rewardPoints: number;
  isFinalAnnouncement?: boolean;
  rewardsDistributed?: boolean;
  mentionRoleId?: string | null;
  displayNames?: Record<string, string>;
}): ContainerBuilder {
  const {
    standings,
    rewardPoints,
    isFinalAnnouncement,
    rewardsDistributed,
    mentionRoleId,
    displayNames,
  } = params;

  const rolePrefix = isFinalAnnouncement && mentionRoleId ? `<@&${mentionRoleId}>\n` : '';
  const heading = isFinalAnnouncement
    ? `${rolePrefix}## 🏆 HAFTANIN YILDIZLARI AÇIKLANDI! (${standings.weekKey})`
    : `## 🏆 Haftanın Yıldızları • Canlı Yarış (${standings.weekKey})`;

  const subtitle = isFinalAnnouncement
    ? rewardsDistributed
      ? `Her kategorinin 1. şampiyonuna **+${rewardPoints} ${ECONOMY_CONFIG.currencyName}** ödülü tanımlandı!`
      : `Bu haftanın en aktif topluluk şampiyonları belli oldu!`
    : `Her Pazar saat **21:00**'da 4 kategorinin liderleri **+${rewardPoints} ${ECONOMY_CONFIG.currencyName}** kazanır!`;

  const blocks = [
    formatCategoryBlock(
      '💬 Mesaj Şampiyonu',
      standings.messages,
      (e) => `\`${e.messages} mesaj\``,
      displayNames,
    ),
    formatCategoryBlock(
      '🎙️ Ses Şampiyonu',
      standings.voiceMinutes,
      (e) => `\`${formatMinutesTr(e.voiceMinutes)}\``,
      displayNames,
    ),
    formatCategoryBlock(
      '⭐ Rep Şampiyonu',
      standings.repCount,
      (e) => `\`${e.repCount} rep\``,
      displayNames,
    ),
    formatCategoryBlock(
      '🎪 Etkinlik Şampiyonu',
      standings.eventWins,
      (e) => `\`${e.eventWins} zafer\``,
      displayNames,
    ),
  ];

  const container = new ContainerBuilder()
    .setAccentColor(isFinalAnnouncement ? UI_COLORS.gold : UI_COLORS.purple)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent([heading, subtitle].join('\n')))
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(blocks.join('\n\n')))
    .addSeparatorComponents(sep(false));

  if (!isFinalAnnouncement) {
    container.addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId('haftalik:refresh')
          .setLabel('Tabloyu Yenile')
          .setEmoji('🔄')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId('haftalik:mystats')
          .setLabel('Bu Haftaki Karnem')
          .setEmoji('📊')
          .setStyle(ButtonStyle.Primary),
      ),
    );
  }

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      isFinalAnnouncement
        ? '-# Yeni hafta Pazartesi 00:00 itibarıyla sıfırdan başlar — tüm şampiyonları tebrikler!'
        : '-# Canlı tabloyu istediğin zaman `/haftanın-yıldızları` komutuyla takip edebilirsin.',
    ),
  );

  return container;
}

function formatGapToLeader(
  userId: string,
  userValue: number,
  leader: WeeklyUserStats | undefined,
  leaderValue: number,
  formatDiff: (diff: number) => string,
): string {
  if (!leader || leaderValue <= 0) return '*(henüz lider yok)*';
  if (leader.userId === userId && userValue > 0) return '👑 **Şu an 1. sıradasın!**';
  const gap = Math.max(1, leaderValue - userValue + 1);
  return `*(1. olmak için \`+${formatDiff(gap)}\`)*`;
}

export function buildWeeklyPersonalStatsCard(params: {
  weekKey: string;
  userId: string;
  displayName: string;
  stats: WeeklyUserStats;
  standings: WeeklyStandings;
  rewardPoints: number;
}): ContainerBuilder {
  const { weekKey, userId, displayName, stats, standings, rewardPoints } = params;
  const msgLeader = standings.messages[0];
  const voiceLeader = standings.voiceMinutes[0];
  const repLeader = standings.repCount[0];
  const eventLeader = standings.eventWins[0];

  return new ContainerBuilder()
    .setAccentColor(UI_COLORS.purple)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `## 📊 Haftalık Yıldızlar Karnesi • \`${weekKey}\``,
          `**${displayName}** için bu haftaki yarış durumu:`,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `> 💬 **Mesaj:** \`${stats.messages}\` ${formatGapToLeader(userId, stats.messages, msgLeader, msgLeader?.messages ?? 0, (d) => `${d} mesaj`)}`,
          `> 🎙️ **Ses Süresi:** \`${formatMinutesTr(stats.voiceMinutes)}\` ${formatGapToLeader(userId, stats.voiceMinutes, voiceLeader, voiceLeader?.voiceMinutes ?? 0, (d) => formatMinutesTr(d))}`,
          `> ⭐ **Alınan Rep:** \`${stats.repCount}\` ${formatGapToLeader(userId, stats.repCount, repLeader, repLeader?.repCount ?? 0, (d) => `${d} rep`)}`,
          `> 🎪 **Etkinlik Zaferi:** \`${stats.eventWins}\` ${formatGapToLeader(userId, stats.eventWins, eventLeader, eventLeader?.eventWins ?? 0, (d) => `${d} zafer`)}`,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep(false))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `-# Her Pazar 21:00'da 4 kategorinin 1. şampiyonlarına +${rewardPoints} ${ECONOMY_CONFIG.currencyName} dağıtılır.`,
      ),
    );
}

export function buildWeeklyConfigCard(settings: GuildSettings): ContainerBuilder {
  const channelText = settings.weeklyChannelId
    ? `<#${settings.weeklyChannelId}>`
    : '`Ayarlı değil (/haftalık-ayar ayarla)`';
  const roleText = settings.weeklyRoleId ? `<@&${settings.weeklyRoleId}>` : '`Ayarlı değil`';

  return new ContainerBuilder()
    .setAccentColor(UI_COLORS.purple)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `## 🏆 Haftanın Yıldızları Ayarları`,
          `Mesaj, Ses, Rep ve Etkinlik haftalık şampiyonluk sistemi:`,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `> 🏆 **Otomatik Pazar Özeti (21:00):** ${settings.weeklyEnabled ? '✅ Açık' : '❌ Kapalı'}`,
          `> 📢 **Duyuru Kanalı:** ${channelText}`,
          `> 🎭 **Etiketlenecek Rol:** ${roleText}`,
          `> 💎 **Kategori Şampiyonu Ödülü:** \`+${settings.weeklyRewardPoints} ${ECONOMY_CONFIG.currencyName}\` *(4 kategori)*`,
          `> 📅 **Son Yayınlanan Hafta:** \`${settings.lastWeeklySummaryWeek ?? 'Henüz yok'}\``,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep(false))
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId('haftalikayar:toggle')
          .setLabel(settings.weeklyEnabled ? 'Haftalık Özet: Açık' : 'Haftalık Özet: Kapalı')
          .setEmoji('🏆')
          .setStyle(settings.weeklyEnabled ? ButtonStyle.Success : ButtonStyle.Secondary),
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '-# Ayarlar için `/haftalık-ayar ayarla`, hemen duyurmak için `/haftalık-ayar şimdi-yayınla` kullan.',
      ),
    );
}
