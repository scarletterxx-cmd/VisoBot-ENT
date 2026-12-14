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
import type { GuildSettings, UserProfile } from '../services/engagementService.js';
import { formatMinutesTr } from './time.js';
import { buildProgressBar, UI_COLORS } from './ui.js';

function separator(divider = true): SeparatorBuilder {
  return new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(divider);
}

export interface LiveVoiceChannelSummary {
  channelId: string;
  activeCount: number;
  happyHourEndsAtMs: number | null;
}

export function buildVoiceHappyHourStartCard(params: {
  channelId: string;
  endsAtMs: number;
  rewardPoints: number;
  activeCount: number;
}): ContainerBuilder {
  const endsUnix = Math.floor(params.endsAtMs / 1000);
  return new ContainerBuilder()
    .setAccentColor(UI_COLORS.purple)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `## 🎙️ SES HAPPY HOUR BAŞLADI!`,
          `<#${params.channelId}> ses kanalında **${params.activeCount} aktif üye** bir araya geldi!`,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(separator())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `> 💎 **Ödül:** Kanalda kulaklığı açık şekilde bulunan her üye **+${params.rewardPoints} ${ECONOMY_CONFIG.currencyName}** kazanır!`,
          `> ⏳ **Bitiş:** <t:${endsUnix}:R> (**2 dakika** sürecek)`,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(separator(false))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '-# Ses kanalına katılıp kulaklığını açık tutarak otomatik olarak puan kazanabilirsin.',
      ),
    );
}

export function buildVoiceHappyHourEndCard(params: {
  channelId: string;
  winnerIds: string[];
  rewardPoints: number;
}): ContainerBuilder {
  const totalDistributed = params.winnerIds.length * params.rewardPoints;
  const winnerList =
    params.winnerIds.length > 0
      ? params.winnerIds.map((id) => `<@${id}>`).join(', ')
      : 'Bu turda ödüle hak kazanan üye olmadı.';

  return new ContainerBuilder()
    .setAccentColor(UI_COLORS.amber)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`## ⏰ Ses Happy Hour Sona Erdi!`),
    )
    .addSeparatorComponents(separator())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `> 🔊 **Kanal:** <#${params.channelId}>`,
          `> 👥 **Kazananlar (${params.winnerIds.length} kişi):** ${winnerList}`,
          `> 💎 **Dağıtılan Toplam:** \`+${totalDistributed} ${ECONOMY_CONFIG.currencyName}\``,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(separator(false))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '-# Ses kanallarında sohbet ettikçe hem dakikalık ödül hem de yeni Ses Happy Hour turları açılır.',
      ),
    );
}

export function buildVoiceStatusCard(params: {
  userId: string;
  displayName?: string;
  profile: UserProfile;
  settings: GuildSettings;
  userStatusText: string;
  liveChannels: LiveVoiceChannelSummary[];
}): ContainerBuilder {
  const interval = Math.max(1, params.settings.voiceIntervalMinutes);
  const progress = Math.min(interval, params.profile.voiceProgressMinutes % interval);
  const remaining = interval - progress;
  const ownerLabel = params.displayName ? `**${params.displayName}**` : `<@${params.userId}>`;

  const lines = [
    `> ⏱️ **Toplam Aktif Ses Süren:** \`${formatMinutesTr(params.profile.voiceMinutes)}\``,
    `> 💎 **Ses Ödülü:** Her \`${interval} dakika\` için \`+${params.settings.voiceRewardPoints} ${ECONOMY_CONFIG.currencyName}\``,
    `> 📊 **Sonraki Ödül İlerlemesi:** ${buildProgressBar(progress, interval, 8)} \`${progress}/${interval} dk\` (Kalan: \`${remaining} dk\`)`,
    `> 🎧 **Anlık Durumun:** ${params.userStatusText}`,
  ];

  const liveLines =
    params.liveChannels.length > 0
      ? params.liveChannels.map((ch) => {
          const hhTag = ch.happyHourEndsAtMs
            ? ` • 🎉 **Ses Happy Hour** (<t:${Math.floor(ch.happyHourEndsAtMs / 1000)}:R>)`
            : '';
          return `• <#${ch.channelId}> — \`${ch.activeCount}\` aktif üye${hhTag}`;
        })
      : ['Şu an ses kanallarında aktif katılımcı bulunmuyor.'];

  return new ContainerBuilder()
    .setAccentColor(UI_COLORS.cyan)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `## 🎙️ Ses Kanalı Aktiviteleri`,
          `${ownerLabel} için ses aktifliği ve canlı kanal özeti:`,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(separator())
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(lines.join('\n')))
    .addSeparatorComponents(separator())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`**🔊 Canlı Ses Kanalları**\n${liveLines.join('\n')}`),
    )
    .addSeparatorComponents(separator(false))
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId('ses:refresh')
          .setLabel('Durumu Yenile')
          .setEmoji('🔄')
          .setStyle(ButtonStyle.Secondary),
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `-# Kural: AFK kanalı dışında, kulaklığı açık en az ${params.settings.voiceMinMembers} kişiyle aynı seste olunca süre ve puan işler.`,
      ),
    );
}

export function buildVoiceConfigCard(settings: GuildSettings): ContainerBuilder {
  const announceText =
    settings.voiceAnnounceChannelId &&
    settings.voiceAnnounceChannelId !== settings.mainChatChannelId
      ? `<#${settings.voiceAnnounceChannelId}>`
      : '`Yalnızca ses kanalı sohbeti`';

  return new ContainerBuilder()
    .setAccentColor(UI_COLORS.purple)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `## ⚙️ Ses Aktivitesi Ayarları`,
          `Sunucu için ses ödülü ve Ses Happy Hour kuralları:`,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(separator())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `> 🎙️ **Ses Ödül Sistemi:** ${settings.voiceActivityEnabled ? '✅ Açık' : '❌ Kapalı'}`,
          `> ⏱️ **Ödül Aralığı & Puanı:** Her \`${settings.voiceIntervalMinutes} dakika\` → \`+${settings.voiceRewardPoints} ${ECONOMY_CONFIG.currencyName}\``,
          `> 👥 **Minimum Aktif Üye:** \`${settings.voiceMinMembers} kişi\``,
          `> 🎉 **Ses Happy Hour:** ${settings.voiceHappyHourEnabled ? '✅ Açık' : '❌ Kapalı'}`,
          `> 🕒 **Ses Happy Hour Kuralı:** Her saat başı (\`xx:00\`) **%${settings.voiceHappyHourChancePercent}** şans • \`${settings.voiceHappyHourTriggerUsers}+ aktif üye\` → \`+${settings.voiceHappyHourRewardPoints} ${ECONOMY_CONFIG.currencyName}\``,
          `> 🔔 **Kazanan Etiketi (Ping):** ${settings.voiceHappyHourMentionUsers ? '✅ Açık' : '❌ Kapalı'}`,
          `> 📢 **Duyuru Kanalı:** ${announceText}`,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(separator(false))
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId('sesayar:toggle_activity')
          .setLabel(settings.voiceActivityEnabled ? 'Ses Ödülü: Açık' : 'Ses Ödülü: Kapalı')
          .setEmoji('🎙️')
          .setStyle(settings.voiceActivityEnabled ? ButtonStyle.Success : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId('sesayar:toggle_happy')
          .setLabel(
            settings.voiceHappyHourEnabled ? 'Ses Happy Hour: Açık' : 'Ses Happy Hour: Kapalı',
          )
          .setEmoji('🎉')
          .setStyle(settings.voiceHappyHourEnabled ? ButtonStyle.Success : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId('sesayar:toggle_mention')
          .setLabel(settings.voiceHappyHourMentionUsers ? 'Etiket: Açık' : 'Etiket: Kapalı')
          .setEmoji('🔔')
          .setStyle(
            settings.voiceHappyHourMentionUsers ? ButtonStyle.Success : ButtonStyle.Secondary,
          ),
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '-# İnce ayarlar için `/ses-ayar ödül` ve `/ses-ayar happy-hour` komutlarını kullanabilirsin.',
      ),
    );
}
