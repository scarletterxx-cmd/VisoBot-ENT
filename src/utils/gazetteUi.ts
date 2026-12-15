import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  StringSelectMenuBuilder,
  TextDisplayBuilder,
  ThumbnailBuilder,
} from 'discord.js';
import { ECONOMY_CONFIG } from '../config/economy.js';
import type { GazetteArchivedEdition, GazetteConfig } from '../db/types.js';
import {
  ALL_GAZETTE_CATEGORIES,
  GAZETTE_CATEGORY_META,
  GAZETTE_SECTION_META,
  GAZETTE_SECTION_ORDER,
  GAZETTE_TONE_LABELS,
  GAZETTE_WEEKDAY_LABELS,
  type GazetteAwardEntry,
  type GazetteEdition,
  type GazettePersonalReport,
} from '../services/gazetteService.js';
import { formatMinutesTr, formatWeekRangeTr } from './time.js';
import { UI_COLORS } from './ui.js';

function sep(divider = true): SeparatorBuilder {
  return new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(divider);
}

export function hexToAccentNumber(hex: string, fallback = UI_COLORS.gold): number {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return fallback;
  return Number.parseInt(clean, 16);
}

function formatDeltaBadge(deltaPct: number | null | undefined): string {
  if (deltaPct === null || deltaPct === undefined) return '';
  if (deltaPct > 0) return ` *(📈 +%${deltaPct})*`;
  if (deltaPct < 0) return ` *(📉 %${deltaPct})*`;
  return ' *(➖ Sabit)*';
}

export function buildGazetteEditionCard(params: {
  edition: GazetteEdition;
  isPreview: boolean;
  rewardsDistributed?: boolean;
  displayNames?: Record<string, string>;
  mvpAvatarUrl?: string | null;
  guildIconUrl?: string | null;
}): ContainerBuilder {
  const { edition, isPreview, rewardsDistributed, displayNames, mvpAvatarUrl, guildIconUrl } =
    params;
  const { config, mvp, awards, summary, customStories } = edition;
  const usePlainNames = Boolean(displayNames && (isPreview || !config.mentionWinners));

  const formatUser = (userId: string): string => {
    if (usePlainNames && displayNames) {
      return displayNames[userId] ? `**${displayNames[userId]}**` : `**Üye (${userId.slice(-4)})**`;
    }
    return `<@${userId}>`;
  };

  const formatPlainUser = (userId: string): string =>
    displayNames?.[userId] ? `**${displayNames[userId]}**` : `**Üye (${userId.slice(-4)})**`;

  const formatHeadline = (headline: string): string => {
    if (!usePlainNames || !displayNames) return headline;
    return headline.replace(/<@(\d+)>/g, (_m, id: string) =>
      displayNames[id] ? `**${displayNames[id]}**` : `Üye (${id.slice(-4)})`,
    );
  };

  const toneMeta = GAZETTE_TONE_LABELS[config.tone];
  const weekdayLabel = GAZETTE_WEEKDAY_LABELS[config.publishWeekday] ?? 'Pazar';
  const hourLabel = `${String(config.publishHour).padStart(2, '0')}:00`;
  const weekRangeLabel = formatWeekRangeTr(edition.weekKey);

  const container = new ContainerBuilder().setAccentColor(
    hexToAccentNumber(config.accentColorHex, UI_COLORS.gold),
  );

  if (config.bannerUrl) {
    container.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder()
          .setURL(config.bannerUrl)
          .setDescription(`${config.paperName} — Sayı #${edition.issueNumber}`),
      ),
    );
  }

  const mastheadLines: string[] = [];
  if (!isPreview && config.mentionRoleId) {
    mastheadLines.push(`<@&${config.mentionRoleId}>`);
  }
  mastheadLines.push(
    isPreview
      ? `# 🗞️ ${config.paperName} • Canlı Baskı`
      : `# 🗞️ ${config.paperName} • Sayı #${edition.issueNumber}`,
  );
  mastheadLines.push(
    `*${config.subtitle}*\n📅 **${weekRangeLabel}**  •  ${toneMeta.emoji} ${toneMeta.label}`,
  );

  if (!config.bannerUrl && guildIconUrl) {
    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(mastheadLines.join('\n')))
        .setThumbnailAccessory(new ThumbnailBuilder().setURL(guildIconUrl)),
    );
  } else {
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(mastheadLines.join('\n')),
    );
  }

  container.addSeparatorComponents(sep());

  // Cover Story / Haftanın MVP'si
  if (mvp) {
    const mvpTitle =
      mvp.awardCount >= 2
        ? `${formatUser(mvp.userId)}  •  \`${mvp.awardCount} köşede zirvede!\``
        : `${formatUser(mvp.userId)}  •  \`Haftanın Kapak Yüzü\``;
    const mvpText = [
      `### 👑 KAPAK HABERİ • Haftanın Yıldızı`,
      mvpTitle,
      `*${mvp.blurb}*`,
      `> ${mvp.awardBadges.join('  •  ')}`,
    ].join('\n');

    if (mvpAvatarUrl) {
      container.addSectionComponents(
        new SectionBuilder()
          .addTextDisplayComponents(new TextDisplayBuilder().setContent(mvpText))
          .setThumbnailAccessory(new ThumbnailBuilder().setURL(mvpAvatarUrl)),
      );
    } else {
      container.addTextDisplayComponents(new TextDisplayBuilder().setContent(mvpText));
    }
    container.addSeparatorComponents(sep());
  }

  if (awards.length > 0) {
    const bySection = new Map<string, GazetteAwardEntry[]>();
    for (const award of awards) {
      const list = bySection.get(award.section) ?? [];
      list.push(award);
      bySection.set(award.section, list);
    }

    const activeSections = GAZETTE_SECTION_ORDER.filter(
      (sec) => (bySection.get(sec)?.length ?? 0) > 0,
    );

    activeSections.forEach((sectionKey, idx) => {
      const secMeta = GAZETTE_SECTION_META[sectionKey];
      const secAwards = bySection.get(sectionKey) ?? [];
      const blocks = secAwards.map((award) => {
        const lines = [`**${award.emoji} ${award.title}**`, `> ${formatHeadline(award.headline)}`];
        if (award.runnerUp) {
          const runnerLabel = award.runnerUp.secondaryUserId
            ? `${formatPlainUser(award.runnerUp.primaryUserId)} & ${formatPlainUser(award.runnerUp.secondaryUserId)}`
            : formatPlainUser(award.runnerUp.primaryUserId);
          lines.push(`-# 🥈 Kıl payı: ${runnerLabel} *(${award.runnerUp.valueText})*`);
        }
        return lines.join('\n');
      });

      if (idx > 0) {
        container.addSeparatorComponents(sep(false));
      }

      container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          [`### ${secMeta.emoji} ${secMeta.title}`, ...blocks].join('\n\n'),
        ),
      );
    });
  } else {
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        'Henüz bu haftaki baskı için yeterli veri birikmedi. Sohbet, ses kanalı, Wordle, etkinlik, Rep ve Starboard aktivitesiyle köşeler otomatik dolmaya başlar!',
      ),
    );
  }

  if (customStories.length > 0) {
    const storyLines = customStories.map((story) => `> • **${story.title}** — ${story.body}`);
    container
      .addSeparatorComponents(sep())
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          [`### ✍️ Editörden Özel Haberler`, ...storyLines].join('\n'),
        ),
      );
  }

  if (config.showServerStats) {
    const longestText =
      summary.longestSessionMinutes > 0 ? formatMinutesTr(summary.longestSessionMinutes) : '—';
    const deltaBadge = formatDeltaBadge(summary.messagesDeltaPct);

    const pulseLines = [
      `### 📊 Haftanın Sunucu Nabzı`,
      `> 💬 Mesaj: \`${summary.totalMessages.toLocaleString('tr-TR')}\`${deltaBadge}  •  🌙 Gece (02–06): \`${summary.totalNightMessages}\`  •  👥 Aktif: \`${summary.activeMembers} üye\``,
      `> ⭐ Rep: \`${summary.totalReps}\`  •  🌟 Starboard: \`${summary.totalStarboards}\`  •  🎙️ En Uzun Ses: \`${longestText}\``,
    ];

    const extraBadges: string[] = [];
    if (summary.dominantVibeText) {
      extraBadges.push(`🌡️ Haftanın Modu: **${summary.dominantVibeText}**`);
    }
    if (summary.totalWordleWins > 0) {
      extraBadges.push(`🟩 Wordle Çözümü: \`${summary.totalWordleWins}\``);
    }
    if (summary.totalEventWins > 0) {
      extraBadges.push(`🎪 Etkinlik: \`${summary.totalEventWins}\``);
    }
    if (extraBadges.length > 0) {
      pulseLines.push(`> ${extraBadges.join('  •  ')}`);
    }

    container
      .addSeparatorComponents(sep())
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(pulseLines.join('\n')));
  }

  if (rewardsDistributed && config.rewardPoints > 0) {
    container
      .addSeparatorComponents(sep(false))
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `🎁 **Baskı Ödülü:** Bu sayıda adı geçen tüm üyelere **+${config.rewardPoints} ${ECONOMY_CONFIG.currencyName}** dağıtıldı!`,
        ),
      );
  }

  const buttons: ButtonBuilder[] = [
    new ButtonBuilder()
      .setCustomId(`gazete:mystats:${edition.weekKey}`)
      .setLabel('Benim Haftalık Karnem')
      .setEmoji('📊')
      .setStyle(ButtonStyle.Primary),
  ];

  if (isPreview) {
    buttons.push(
      new ButtonBuilder()
        .setCustomId(`gazete:refresh:${edition.weekKey}`)
        .setLabel('Yenile')
        .setEmoji('🔄')
        .setStyle(ButtonStyle.Secondary),
    );
  }

  const footerLine =
    config.footerText?.trim() ||
    `Her ${weekdayLabel} ${hourLabel} (TR) otomatik basılır • Canlı baskı için /gazete`;

  container
    .addSeparatorComponents(sep(false))
    .addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(...buttons))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`-# ${footerLine}`));

  return container;
}

export function buildGazettePersonalReportCard(params: {
  paperName: string;
  userId: string;
  report: GazettePersonalReport;
}): ContainerBuilder {
  const { paperName, userId, report } = params;
  const m = report.metrics;

  const container = new ContainerBuilder()
    .setAccentColor(report.leadingCategories.length > 0 ? UI_COLORS.gold : UI_COLORS.brand)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `## 📊 ${paperName} • Kişisel Haftalık Karne`,
          `<@${userId}> için **${formatWeekRangeTr(report.weekKey)}** canlı istatistiklerin:`,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep());

  if (report.leadingCategories.length > 0) {
    const badges = report.leadingCategories.map((c) => `${c.emoji} **${c.title}**`).join('  •  ');
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`🏆 **Şu An Önde Olduğun Köşeler:**\n> ${badges}`),
    );
    container.addSeparatorComponents(sep(false));
  }

  if (!m) {
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        'Bu hafta henüz kayıtlı bir gazete istatistiğin yok. Sohbete katıl, ses odasına gir veya arkadaşlarına yanıt/Rep ver — karnen anında oluşsun!',
      ),
    );
  } else {
    const avgChars = m.messages > 0 ? Math.round(m.totalChars / m.messages) : 0;
    const buddyLine = report.topBuddy
      ? `<@${report.topBuddy.userId}> (\`${report.topBuddy.replyCount}\` yanıt • \`${report.topBuddy.repCount}\` Rep)`
      : '`Henüz yok`';

    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `> 💬 **Mesaj:** \`${m.messages}\` *(ort. \`${avgChars}\` karakter/mesaj)*`,
          `> 🌙 **Gece Kuşu (02:00–06:00):** \`${m.nightMessages}\` mesaj • \`${formatMinutesTr(m.nightVoiceMinutes)}\` ses`,
          `> 🎙️ **En Uzun Tek Ses Oturumu:** \`${formatMinutesTr(m.longestVoiceSessionMinutes)}\``,
          `> 🤝 **Haftanın Kankası:** ${buddyLine}`,
          `> ⭐ **Rep & Starboard:** \`${m.repCount}\` Rep • \`${m.starboardCount}\` Starboard`,
          `> 🔥 **Sohbet Enerjisi:** \`${m.repliesReceived}\` yanıt aldı • \`${m.reactionsGiven}\` tepki verdi`,
        ].join('\n'),
      ),
    );
  }

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      '-# Bu karne yalnızca sana görünür. İstatistikler her hafta Pazartesi sıfırlanır.',
    ),
  );

  return container;
}

export function buildGazetteAdminPanelCard(config: GazetteConfig): ContainerBuilder {
  const toneMeta = GAZETTE_TONE_LABELS[config.tone];
  const weekdayLabel = GAZETTE_WEEKDAY_LABELS[config.publishWeekday] ?? 'Pazar';
  const hourLabel = `${String(config.publishHour).padStart(2, '0')}:00`;
  const channelText = config.channelId
    ? `<#${config.channelId}>`
    : '`Ayarlanmamış (/gazete-ayar takvim)`';
  const roleText = config.mentionRoleId ? `<@&${config.mentionRoleId}>` : '`Yok`';
  const bannerText = config.bannerUrl ? '[Ayarlı](' + config.bannerUrl + ')' : '`Yok`';

  const categoryLines = ALL_GAZETTE_CATEGORIES.map((cat) => {
    const meta = GAZETTE_CATEGORY_META[cat];
    const override = config.categoryOverrides[cat];
    const enabled = config.enabledCategories.includes(cat);
    const emoji = override?.emoji ?? meta.defaultEmoji;
    const title = override?.title ?? meta.defaultTitle;
    const customBadge = override ? ' *(özelleştirilmiş)*' : '';
    return `${enabled ? '✅' : '❌'} ${emoji} **${title}** (\`${cat}\`)${customBadge}`;
  });

  return new ContainerBuilder()
    .setAccentColor(hexToAccentNumber(config.accentColorHex, UI_COLORS.gold))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `## ⚙️ ${config.paperName} — Yönetim & Özelleştirme Paneli`,
          `Haftalık sunucu magazin gazetesinin kimliğini, takvimini ve köşelerini buradan yönet.`,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `**🗞️ Kimlik & Tasarım**`,
          `> 🏷️ **Ad / Slogan:** **${config.paperName}** — *${config.subtitle}*`,
          `> 🎨 **Tema Rengi:** \`${config.accentColorHex}\`  •  ${toneMeta.emoji} **Üslup:** \`${toneMeta.label}\``,
          `> 🖼️ **Kapak Görseli:** ${bannerText}  •  📚 **Son Sayı:** \`#${config.issueNumber}\``,
          '',
          `**📅 Takvim & Ödül**`,
          `> 📡 **Durum:** ${config.enabled ? '✅ Aktif' : '⏸️ Kapalı'}  •  📢 **Kanal:** ${channelText}`,
          `> ⏰ **Yayın Zamanı:** \`Her ${weekdayLabel} ${hourLabel} (TR)\`  •  🔔 **Rol:** ${roleText}`,
          `> 💎 **Köşe Ödülü:** \`+${config.rewardPoints} ${ECONOMY_CONFIG.currencyName}\`  •  📊 **Sunucu Özeti:** ${config.showServerStats ? 'Açık' : 'Kapalı'}  •  🏷️ **Kazanan Etiketi:** ${config.mentionWinners ? 'Açık' : 'Kapalı'}`,
          `> ✍️ **Bekleyen Özel Haber:** \`${config.customStories.length}/${ECONOMY_CONFIG.gazette.maxCustomStories}\``,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep(false))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `**📰 Aktif Köşeler (${config.enabledCategories.length}/${ALL_GAZETTE_CATEGORIES.length})**`,
          ...categoryLines,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep(false))
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId('gazeteayar:toggle_enabled')
          .setLabel(config.enabled ? 'Gazeteyi Durdur' : 'Gazeteyi Aç')
          .setEmoji(config.enabled ? '⏸️' : '▶️')
          .setStyle(config.enabled ? ButtonStyle.Danger : ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId('gazeteayar:cycle_tone')
          .setLabel(`Üslup: ${toneMeta.label.split(' ')[0]}`)
          .setEmoji(toneMeta.emoji)
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId('gazeteayar:toggle_stats')
          .setLabel(config.showServerStats ? 'Özet: Açık' : 'Özet: Kapalı')
          .setEmoji('📊')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId('gazeteayar:toggle_mentions')
          .setLabel(config.mentionWinners ? 'Etiket: Açık' : 'Etiket: Kapalı')
          .setEmoji('🏷️')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId('gazeteayar:preview')
          .setLabel('Canlı Önizle')
          .setEmoji('👀')
          .setStyle(ButtonStyle.Success),
      ),
    )
    .addActionRowComponents(
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId('gazeteayar:toggle_cat')
          .setPlaceholder('📰 Bir köşeyi hızlıca aç / kapat')
          .setMinValues(1)
          .setMaxValues(1)
          .addOptions(
            ALL_GAZETTE_CATEGORIES.map((cat) => {
              const meta = GAZETTE_CATEGORY_META[cat];
              const override = config.categoryOverrides[cat];
              const enabled = config.enabledCategories.includes(cat);
              return {
                label: `${enabled ? '✅' : '❌'} ${override?.title ?? meta.defaultTitle}`,
                value: cat,
                description: meta.description.slice(0, 100),
                emoji: override?.emoji ?? meta.defaultEmoji,
              };
            }),
          ),
      ),
    )
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId('gazeteayar:add_story_modal')
          .setLabel('Hızlı Haber Ekle')
          .setEmoji('✍️')
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId('gazeteayar:publish_now')
          .setLabel('Şimdi Bas')
          .setEmoji('🗞️')
          .setStyle(ButtonStyle.Success)
          .setDisabled(!config.channelId),
        new ButtonBuilder()
          .setCustomId('gazeteayar:archive:0:open')
          .setLabel('Arşiv (Admin)')
          .setEmoji('📚')
          .setStyle(ButtonStyle.Secondary),
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '-# Detaylı düzenleme: `/gazete-ayar kimlik` · `/gazete-ayar takvim` · `/gazete-ayar kose` · `/gazete-ayar haber-ekle` · `/gazete-ayar yayinla` · `/gazete-ayar arsiv`',
      ),
    );
}

export function buildGazetteArchiveCard(params: {
  archive: GazetteArchivedEdition;
  index: number;
  total: number;
  displayNames?: Record<string, string>;
}): ContainerBuilder {
  const { archive, index, total, displayNames } = params;
  const toneMeta = GAZETTE_TONE_LABELS[archive.tone];
  const publishedUnix = Math.floor(archive.publishedAt / 1000);

  const formatHeadline = (headline: string): string => {
    if (!displayNames) return headline;
    return headline.replace(/<@(\d+)>/g, (_m, id: string) =>
      displayNames[id] ? `**${displayNames[id]}**` : `Üye (${id.slice(-4)})`,
    );
  };

  const container = new ContainerBuilder().setAccentColor(
    hexToAccentNumber(archive.accentColorHex, UI_COLORS.gold),
  );

  container
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `## 📚 ${archive.paperName} Arşivi • Sayı #${archive.issueNumber}`,
          `*${archive.subtitle}*  •  📅 **${formatWeekRangeTr(archive.weekKey)}**  •  ${toneMeta.emoji} ${toneMeta.label}`,
          `> 🕒 **Yayın Tarihi:** <t:${publishedUnix}:f>  •  📄 **Arşiv Kaydı:** \`${index + 1}/${total}\``,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep());

  if (archive.awards.length > 0) {
    const awardBlocks = archive.awards.map((award) => {
      const lines = [`**${award.emoji} ${award.title}**`, `> ${formatHeadline(award.headline)}`];
      if (award.runnerUpText) {
        lines.push(`-# 🥈 Kıl payı: ${award.runnerUpText}`);
      }
      return lines.join('\n');
    });
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(awardBlocks.join('\n\n')),
    );
  } else {
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent('Bu sayıda köşe ödülü kaydı bulunmuyor.'),
    );
  }

  if (archive.customStories.length > 0) {
    const storyLines = archive.customStories.map((story) => `• **${story.title}** — ${story.body}`);
    container
      .addSeparatorComponents(sep(false))
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent([`### ✍️ Özel Haberler`, ...storyLines].join('\n')),
      );
  }

  if (archive.showServerStats) {
    const longestText =
      archive.summary.longestSessionMinutes > 0
        ? formatMinutesTr(archive.summary.longestSessionMinutes)
        : '—';
    container
      .addSeparatorComponents(sep(false))
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          [
            `**📊 Haftanın Sunucu Özeti**`,
            `> 💬 Mesaj: \`${archive.summary.totalMessages}\`  •  🌙 Gece: \`${archive.summary.totalNightMessages}\`  •  ⭐ Rep: \`${archive.summary.totalReps}\``,
            `> 🌟 Starboard: \`${archive.summary.totalStarboards}\`  •  👥 Aktif Üye: \`${archive.summary.activeMembers}\`  •  🎙️ En Uzun Ses: \`${longestText}\``,
          ].join('\n'),
        ),
      );
  }

  const prevIdx = Math.max(0, index - 1);
  const nextIdx = Math.min(total - 1, index + 1);

  container
    .addSeparatorComponents(sep(false))
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`gazeteayar:archive:${prevIdx}:prev`)
          .setLabel('Daha Yeni Sayı')
          .setEmoji('◀️')
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(index <= 0),
        new ButtonBuilder()
          .setCustomId(`gazeteayar:archive:${nextIdx}:next`)
          .setLabel('Daha Eski Sayı')
          .setEmoji('▶️')
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(index >= total - 1),
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '-# Yalnızca yöneticilere özel VisoGazete arşivi • Yayınlanan tüm sayılar otomatik saklanır.',
      ),
    );

  return container;
}
