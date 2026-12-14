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
import type { GuildSettings } from '../services/engagementService.js';
import type { ActiveQuickRound, QuickEventType } from '../services/quickEventService.js';
import { UI_COLORS } from './ui.js';

function sep(divider = true): SeparatorBuilder {
  return new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(divider);
}

const QUICK_EVENT_META: Record<QuickEventType, { emoji: string; title: string; color: number }> = {
  kelime: { emoji: '🧩', title: 'Kelime Karıştırma', color: UI_COLORS.cyan },
  matematik: { emoji: '🧮', title: 'Hızlı Matematik', color: UI_COLORS.amber },
  bilgi: { emoji: '🧠', title: 'Bilgi Yarışması', color: UI_COLORS.purple },
};

const TRIVIA_LABELS = ['A', 'B', 'C', 'D'] as const;

export function buildNumberGuessStartCard(params: {
  min: number;
  max: number;
  rewardPoints: number;
  endsAtMs: number;
  mentionRoleId?: string | null;
}): ContainerBuilder {
  const endsUnix = Math.floor(params.endsAtMs / 1000);
  const roleLine = params.mentionRoleId ? `<@&${params.mentionRoleId}>\n` : '';
  return new ContainerBuilder()
    .setAccentColor(UI_COLORS.cyan)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `${roleLine}## 🎯 Sayı Tahmini Etkinliği Başladı!`,
          `Aklımdan **${params.min}** ile **${params.max}** arasında bir sayı tuttum. İlk doğru bilen kazanır!`,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `> 🔢 **Aralık:** \`${params.min} - ${params.max}\``,
          `> 💎 **Ödül:** \`+${params.rewardPoints} ${ECONOMY_CONFIG.currencyName}\``,
          `> ⏳ **Bitiş:** <t:${endsUnix}:R>`,
          `> 💡 **İpucu:** Tahmin ettiğin sayıyı doğrudan bu kanala yaz; bot **⬆️ Yukarı / ⬇️ Aşağı** tepkisiyle yönlendirir!`,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep(false))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '-# Spam önlemek için tahminler arası 2.5 saniye bekleme vardır.',
      ),
    );
}

export function buildNumberGuessWinCard(params: {
  winnerId: string;
  winnerName?: string;
  secret: number;
  attempts: number;
  elapsedMs?: number;
  rewardPoints: number;
  totalVisoPoints: number;
}): ContainerBuilder {
  const winnerLabel = params.winnerName ? `**${params.winnerName}**` : `<@${params.winnerId}>`;
  const speedLine =
    params.elapsedMs !== undefined
      ? `> ⚡ **Süre:** \`${(params.elapsedMs / 1000).toFixed(1)} saniye\``
      : null;
  return new ContainerBuilder()
    .setAccentColor(UI_COLORS.emerald)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [`## 🎉 Doğru Sayı Bulundu!`, `${winnerLabel} gizli sayıyı doğru tahmin etti!`].join('\n'),
      ),
    )
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `> 🎯 **Tutulan Sayı:** \`${params.secret}\``,
          `> 💎 **Kazanılan Ödül:** \`+${params.rewardPoints} ${ECONOMY_CONFIG.currencyName}\``,
          `> 💰 **Yeni Bakiye:** \`${params.totalVisoPoints} ${ECONOMY_CONFIG.currencyName}\``,
          `> 📊 **Toplam Deneme:** \`${params.attempts} tahmin\``,
          ...(speedLine ? [speedLine] : []),
        ].join('\n'),
      ),
    );
}

export function buildNumberGuessTimeoutCard(params: {
  secret: number;
  attempts: number;
}): ContainerBuilder {
  return new ContainerBuilder()
    .setAccentColor(UI_COLORS.amber)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`## ⏰ Sayı Tahmini Süresi Doldu!`),
    )
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `Kimse doğru sayıyı bulamadı.`,
          `> 🎯 **Doğru Sayı:** \`${params.secret}\``,
          `> 📊 **Yapılan Tahmin:** \`${params.attempts}\``,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep(false))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent('-# Bir sonraki etkinlikte bol şans!'),
    );
}

export function buildQuickEventStartCard(
  round: ActiveQuickRound,
  options?: { mentionRoleId?: string | null; disabledButtons?: boolean },
): ContainerBuilder {
  const meta = QUICK_EVENT_META[round.type];
  const endsUnix = Math.floor(round.endsAtMs / 1000);
  const roleLine = options?.mentionRoleId ? `<@&${options.mentionRoleId}>\n` : '';

  const container = new ContainerBuilder().setAccentColor(meta.color);

  if (round.type === 'kelime') {
    container
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          [
            `${roleLine}## ${meta.emoji} ${meta.title} Başladı!`,
            `Karışık harflerden oluşan kelimeyi sohbete ilk yazan ödülü kapar!`,
          ].join('\n'),
        ),
      )
      .addSeparatorComponents(sep())
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          [
            `> 🔤 **Karışık Harfler:** \`${round.scrambled}\``,
            `> 🏷️ **Kategori:** \`${round.category}\``,
            `> 💎 **Ödül:** \`+${round.rewardPoints} ${ECONOMY_CONFIG.currencyName}\``,
            `> ⏳ **Bitiş:** <t:${endsUnix}:R>`,
          ].join('\n'),
        ),
      );
  } else if (round.type === 'matematik') {
    container
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          [
            `${roleLine}## ${meta.emoji} ${meta.title} Başladı!`,
            `İşlemin sonucunu sohbete ilk yazan ödülü kapar!`,
          ].join('\n'),
        ),
      )
      .addSeparatorComponents(sep())
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          [
            `> ➗ **Soru:** \`${round.expression} = ?\``,
            `> 💎 **Ödül:** \`+${round.rewardPoints} ${ECONOMY_CONFIG.currencyName}\``,
            `> ⏳ **Bitiş:** <t:${endsUnix}:R>`,
          ].join('\n'),
        ),
      );
  } else {
    const choiceLines = round.options
      .map((opt, idx) => `**${TRIVIA_LABELS[idx]})** ${opt}`)
      .join('\n');

    container
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          [
            `${roleLine}## ${meta.emoji} ${meta.title} Başladı!`,
            `**[${round.category}]** ${round.question}`,
          ].join('\n'),
        ),
      )
      .addSeparatorComponents(sep())
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          [
            choiceLines,
            '',
            `> 💎 **Ödül:** \`+${round.rewardPoints} ${ECONOMY_CONFIG.currencyName}\``,
            `> ⏳ **Bitiş:** <t:${endsUnix}:R>`,
          ].join('\n'),
        ),
      )
      .addActionRowComponents(
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          round.options.map((_, idx) =>
            new ButtonBuilder()
              .setCustomId(`trivia:${round.id}:${idx}`)
              .setLabel(TRIVIA_LABELS[idx]!)
              .setStyle(ButtonStyle.Primary)
              .setDisabled(Boolean(options?.disabledButtons)),
          ),
        ),
      )
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          '-# Her üyenin bu soruda yalnızca 1 cevap hakkı vardır.',
        ),
      );
  }

  return container;
}

export function buildWordHintCard(params: {
  scrambled: string;
  category: string;
  hintText: string;
  endsAtMs: number;
}): ContainerBuilder {
  const endsUnix = Math.floor(params.endsAtMs / 1000);
  return new ContainerBuilder()
    .setAccentColor(UI_COLORS.cyan)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `### 💡 Kelime Karıştırma İpucu!`,
          `> 🔤 **Karışık:** \`${params.scrambled}\`  •  🏷️ **Kategori:** \`${params.category}\``,
          `> 🧩 **İpucu:** \`${params.hintText}\`  •  ⏳ <t:${endsUnix}:R>`,
        ].join('\n'),
      ),
    );
}

export function buildQuickEventWinCard(params: {
  eventType: QuickEventType;
  winnerId: string;
  winnerName?: string;
  answerDisplay: string;
  attempts: number;
  elapsedMs?: number;
  rewardPoints: number;
  totalVisoPoints: number;
}): ContainerBuilder {
  const meta = QUICK_EVENT_META[params.eventType];
  const winnerLabel = params.winnerName ? `**${params.winnerName}**` : `<@${params.winnerId}>`;
  const speedLine =
    params.elapsedMs !== undefined
      ? `> ⚡ **Cevap Süresi:** \`${(params.elapsedMs / 1000).toFixed(1)} saniye\``
      : null;
  return new ContainerBuilder()
    .setAccentColor(UI_COLORS.emerald)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [`## 🎉 ${meta.title} Kazananı!`, `${winnerLabel} doğru cevabı bildi!`].join('\n'),
      ),
    )
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `> ✅ **Doğru Cevap:** \`${params.answerDisplay}\``,
          `> 💎 **Kazanılan Ödül:** \`+${params.rewardPoints} ${ECONOMY_CONFIG.currencyName}\``,
          `> 💰 **Yeni Bakiye:** \`${params.totalVisoPoints} ${ECONOMY_CONFIG.currencyName}\``,
          `> 📊 **Toplam Deneme:** \`${params.attempts}\``,
          ...(speedLine ? [speedLine] : []),
        ].join('\n'),
      ),
    );
}

export function buildQuickEventTimeoutCard(round: ActiveQuickRound): ContainerBuilder {
  const meta = QUICK_EVENT_META[round.type];
  const answerDisplay =
    round.type === 'kelime'
      ? round.word
      : round.type === 'matematik'
        ? String(round.answer)
        : round.options[round.correctIndex];

  return new ContainerBuilder()
    .setAccentColor(UI_COLORS.amber)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`## ⏰ ${meta.title} Süresi Doldu!`),
    )
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `Kimse doğru cevabı bulamadı.`,
          `> ✅ **Doğru Cevap:** \`${answerDisplay}\``,
          `> 📊 **Toplam Deneme:** \`${round.attempts}\``,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep(false))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent('-# Bir sonraki etkinlikte bol şans!'),
    );
}

export function buildEventConfigCard(settings: GuildSettings): ContainerBuilder {
  const channelText = settings.eventChannelId
    ? `<#${settings.eventChannelId}>`
    : '`Ayarlı değil (/etkinlik-ayar kanal)`';
  const roleText = settings.eventRoleId ? `<@&${settings.eventRoleId}>` : '`Ayarlı değil`';
  const intervalMinutes = Math.round(settings.guessIntervalMs / 60_000);
  const modeLabel =
    settings.autoEventMode === 'guess_only'
      ? '🎯 Yalnızca Sayı Tahmini'
      : '🎲 Karışık (Sayı, Kelime, Matematik, Bilgi)';

  return new ContainerBuilder()
    .setAccentColor(UI_COLORS.purple)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [`## 🎪 Etkinlik Ayarları`, `Sunucu etkinlik sohbeti yapılandırması:`].join('\n'),
      ),
    )
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `> 💬 **Etkinlik Kanalı:** ${channelText}`,
          `> 🎭 **Etkinlik Rolü:** ${roleText}`,
          `> 🎪 **Otomatik Etkinlikler:** ${settings.guessEnabled ? '✅ Açık' : '❌ Kapalı'}`,
          `> 🔀 **Otomatik Mod:** ${modeLabel}`,
          `> 🔢 **Sayı Aralığı:** \`${settings.guessMin} - ${settings.guessMax}\``,
          `> 💎 **Ödül:** \`+${settings.guessRewardPoints} ${ECONOMY_CONFIG.currencyName}\``,
          `> ⏱️ **Otomatik Aralık:** \`${intervalMinutes} dakika\``,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep(false))
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId('etkinlikayar:toggle_enabled')
          .setLabel(settings.guessEnabled ? 'Otomatik: Açık' : 'Otomatik: Kapalı')
          .setEmoji('🎪')
          .setStyle(settings.guessEnabled ? ButtonStyle.Success : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId('etkinlikayar:toggle_mode')
          .setLabel(settings.autoEventMode === 'guess_only' ? 'Mod: Sadece Sayı' : 'Mod: Karışık')
          .setEmoji('🔀')
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId('etkinlikayar:start_now')
          .setLabel('Şimdi Başlat (Etiketsiz)')
          .setEmoji('🎲')
          .setStyle(ButtonStyle.Success)
          .setDisabled(!settings.eventChannelId),
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '-# Etkinlikler: `/etkinlik sayı-tahmini`, `/etkinlik kelime`, `/etkinlik matematik`, `/etkinlik bilgi`, `/etkinlik rastgele`, `/etkinlik durdur` (manuel başlatmalarda rol etiketi atılmaz).',
      ),
    );
}
