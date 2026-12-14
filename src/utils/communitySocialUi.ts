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
import type {
  BlindBuddyConfig,
  BlindBuddyWeekState,
  VibeCheckConfig,
  VibeCheckDayState,
} from '../db/types.js';
import { GAZETTE_WEEKDAY_LABELS } from '../services/gazetteService.js';
import { computeVibeSummary, VIBE_MOODS } from '../services/vibeCheckService.js';
import { buildProgressBar, UI_COLORS } from './ui.js';

function sep(divider = true): SeparatorBuilder {
  return new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(divider);
}

export function buildBlindBuddyCard(params: {
  config: BlindBuddyConfig;
  state: BlindBuddyWeekState;
  displayNames: Record<string, string>;
}): ContainerBuilder {
  const { config, state, displayNames } = params;
  const formatName = (id: string) => `**${displayNames[id] ?? `Üye (${id.slice(-4)})`}**`;
  const completedCount = state.pairs.filter((p) => p.completed).length;
  const weekdayLabel = GAZETTE_WEEKDAY_LABELS[config.pairWeekday] ?? 'Pazartesi';
  const hourLabel = `${String(config.pairHour).padStart(2, '0')}:00`;

  const container = new ContainerBuilder()
    .setAccentColor(UI_COLORS.cyan)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `## 🤝 Haftalık Rastgele Eşleşme • \`${state.weekKey}\``,
          `Yeni insanlarla kaynaş, ortak mini görevi tamamla ve **+${config.rewardPoints} ${ECONOMY_CONFIG.currencyName}** kazan!`,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `> 🎲 **Bekleme Havuzu:** \`${state.signupUserIds.length}\` üye`,
          `> 👥 **Aktif Eşleşme:** \`${state.pairs.length}\` grup  •  ✅ **Tamamlanan:** \`${completedCount}\``,
          `> 💎 **Görev Ödülü:** Kişi başı **+${config.rewardPoints} ${ECONOMY_CONFIG.currencyName}**`,
        ].join('\n'),
      ),
    );

  if (state.pairs.length > 0) {
    const pairLines = state.pairs.slice(0, 10).map((pair, idx) => {
      const names = pair.memberIds.map(formatName).join(' & ');
      const bar = buildProgressBar(pair.progress, Math.max(1, pair.target), 6);
      const badge = pair.completed
        ? '✅ Tamamlandı'
        : `${bar} \`${pair.progress}/${pair.target} ${pair.unit}\``;
      return `\`#${idx + 1}\` ${names} — ${badge}\n> -# ${pair.missionText}`;
    });

    container
      .addSeparatorComponents(sep(false))
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          [`**📋 Bu Haftanın Eşleşmeleri**`, ...pairLines].join('\n'),
        ),
      );
  } else {
    container
      .addSeparatorComponents(sep(false))
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          'Henüz bu hafta eşleştirme yapılmadı. Aşağıdaki **🎲 Beni Eşleştir** butonuna basarak havuza katıl!',
        ),
      );
  }

  container
    .addSeparatorComponents(sep(false))
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`buddy:toggle:${state.weekKey}`)
          .setLabel('Beni Eşleştir / Çık')
          .setEmoji('🎲')
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(`buddy:mine:${state.weekKey}`)
          .setLabel('Benim Eşleşmem')
          .setEmoji('🔍')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`buddy:refresh:${state.weekKey}`)
          .setLabel('İlerlemeyi Yenile')
          .setEmoji('🔄')
          .setStyle(ButtonStyle.Secondary),
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `-# Otomatik eşleştirme: Her ${weekdayLabel} ${hourLabel} (TR) • Görevler bot tarafından gerçek aktiviteyle (ses, ekran yayını, kamera, yanıt, rep) otomatik doğrulanır.`,
      ),
    );

  return container;
}

export function buildBlindBuddyConfigCard(config: BlindBuddyConfig): ContainerBuilder {
  const channelText = config.channelId
    ? `<#${config.channelId}>`
    : '`Ayarlı değil (/eslesme-ayar ayarla)`';
  const weekdayLabel = GAZETTE_WEEKDAY_LABELS[config.pairWeekday] ?? 'Pazartesi';
  const hourLabel = `${String(config.pairHour).padStart(2, '0')}:00`;

  return new ContainerBuilder()
    .setAccentColor(config.enabled ? UI_COLORS.cyan : UI_COLORS.amber)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `## ⚙️ Haftalık Eşleşme (Blind Buddy) Ayarları`,
          `Haftalık rastgele eşleşme kanal, zaman ve ödül ayarları:`,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `> 📡 **Durum:** ${config.enabled ? '✅ Aktif' : '⏸️ Kapalı'}`,
          `> 📢 **Kanal:** ${channelText}`,
          `> ⏰ **Otomatik Eşleştirme:** \`Her ${weekdayLabel} ${hourLabel} (TR)\``,
          `> 💎 **Görev Ödülü:** \`+${config.rewardPoints} ${ECONOMY_CONFIG.currencyName}\` *(kişi başı)*`,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep(false))
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId('buddyayar:toggle')
          .setLabel(config.enabled ? 'Sistemi Kapat' : 'Sistemi Aç')
          .setEmoji(config.enabled ? '⏸️' : '▶️')
          .setStyle(config.enabled ? ButtonStyle.Danger : ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId('buddyayar:pair_now')
          .setLabel('Şimdi Eşleştir')
          .setEmoji('🎲')
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId('buddyayar:post_now')
          .setLabel('Panoyu Gönder')
          .setEmoji('📤')
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(!config.channelId),
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '-# Komutlar: `/eslesme-ayar ayarla` · `/eslesme-ayar eslestir` · `/eslesme-ayar gonder`',
      ),
    );
}

export function buildVibeCheckCard(params: {
  config: VibeCheckConfig;
  state: VibeCheckDayState;
}): ContainerBuilder {
  const { config, state } = params;
  const summary = computeVibeSummary(state);
  const timeLabel = `${String(config.hour).padStart(2, '0')}:${String(config.minute).padStart(2, '0')}`;

  const headline = summary.dominant
    ? `> **Sunucunun \`%${summary.dominant.percent}\`'i şu an ${summary.dominant.meta.emoji} ${summary.dominant.meta.headline}!** *(${summary.totalVotes} kişi oy verdi)*`
    : '> *Henüz kimse oy vermedi — bugün modun nasıl? İlk oyu sen ver!*';

  const barLines = VIBE_MOODS.map((mood) => {
    const count = summary.counts[mood.key];
    const percent = summary.percents[mood.key];
    const bar = buildProgressBar(count, Math.max(1, summary.totalVotes), 10);
    return `${mood.emoji} **${mood.label}**\n${bar}  \`%${percent}\` *(${count})*`;
  });

  return new ContainerBuilder()
    .setAccentColor(UI_COLORS.purple)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `## 🌡️ Akşam Vibe Check • \`${state.dayKey}\``,
          `Bugün modun nasıl? Aşağıdan seç, canlı sunucu barometresini gör ve **+${config.rewardPoints} ${ECONOMY_CONFIG.currencyName}** kazan!`,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(headline))
    .addSeparatorComponents(sep(false))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(barLines.join('\n')))
    .addSeparatorComponents(sep(false))
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        ...VIBE_MOODS.map((mood) =>
          new ButtonBuilder()
            .setCustomId(`vibe:vote:${state.dayKey}:${mood.key}`)
            .setLabel(mood.label)
            .setEmoji(mood.emoji)
            .setStyle(
              summary.dominant?.meta.key === mood.key ? ButtonStyle.Primary : ButtonStyle.Secondary,
            ),
        ),
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `-# Oy değiştirilebilir; +${config.rewardPoints} ${ECONOMY_CONFIG.currencyName} ödülü günde 1 kez verilir • Her akşam ${timeLabel} (TR)`,
      ),
    );
}

export function buildVibeCheckConfigCard(config: VibeCheckConfig): ContainerBuilder {
  const channelText = config.channelId
    ? `<#${config.channelId}>`
    : '`Ayarlı değil (/vibe-ayar ayarla)`';
  const timeLabel = `${String(config.hour).padStart(2, '0')}:${String(config.minute).padStart(2, '0')}`;

  return new ContainerBuilder()
    .setAccentColor(config.enabled ? UI_COLORS.purple : UI_COLORS.amber)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `## ⚙️ Akşam Vibe Check Ayarları`,
          `Günlük canlı ruh hali barometresi yapılandırması:`,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `> 📡 **Durum:** ${config.enabled ? '✅ Aktif' : '⏸️ Kapalı'}`,
          `> 📢 **Kanal:** ${channelText}`,
          `> ⏰ **Gönderim Saati:** \`Her akşam ${timeLabel} (TR)\``,
          `> 💎 **Katılım Ödülü:** \`+${config.rewardPoints} ${ECONOMY_CONFIG.currencyName}\` *(günde 1 kez)*`,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep(false))
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId('vibeayar:toggle')
          .setLabel(config.enabled ? 'Vibe Check Kapat' : 'Vibe Check Aç')
          .setEmoji(config.enabled ? '⏸️' : '▶️')
          .setStyle(config.enabled ? ButtonStyle.Danger : ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId('vibeayar:post_now')
          .setLabel('Şimdi Gönder')
          .setEmoji('📤')
          .setStyle(ButtonStyle.Primary)
          .setDisabled(!config.channelId),
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '-# Komutlar: `/vibe-ayar ayarla` · `/vibe-ayar gonder` · `/vibe`',
      ),
    );
}
