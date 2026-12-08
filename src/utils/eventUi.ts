import {
  ContainerBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
} from 'discord.js';
import { ECONOMY_CONFIG } from '../config/economy.js';
import type { GuildSettings } from '../services/engagementService.js';
import { UI_COLORS } from './ui.js';

function sep(divider = true): SeparatorBuilder {
  return new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(divider);
}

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
  secret: number;
  attempts: number;
  rewardPoints: number;
  totalVisoPoints: number;
}): ContainerBuilder {
  return new ContainerBuilder()
    .setAccentColor(UI_COLORS.emerald)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [`## 🎉 Doğru Sayı Bulundu!`, `<@${params.winnerId}> gizli sayıyı doğru tahmin etti!`].join(
          '\n',
        ),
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

export function buildEventConfigCard(settings: GuildSettings): ContainerBuilder {
  const channelText = settings.eventChannelId
    ? `<#${settings.eventChannelId}>`
    : '`Ayarlı değil (/etkinlik-ayar kanal)`';
  const roleText = settings.eventRoleId ? `<@&${settings.eventRoleId}>` : '`Ayarlı değil`';
  const intervalMinutes = Math.round(settings.guessIntervalMs / 60_000);

  return new ContainerBuilder()
    .setAccentColor(UI_COLORS.purple)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [`## 🎪 Etkinlik & Sayı Tahmini Ayarları`, `Sunucu etkinlik sohbeti yapılandırması:`].join(
          '\n',
        ),
      ),
    )
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `> 💬 **Etkinlik Kanalı:** ${channelText}`,
          `> 🎭 **Etkinlik Rolü:** ${roleText}`,
          `> 🎯 **Otomatik Sayı Tahmini:** ${settings.guessEnabled ? '✅ Açık' : '❌ Kapalı'}`,
          `> 🔢 **Sayı Aralığı:** \`${settings.guessMin} - ${settings.guessMax}\``,
          `> 💎 **Kazanan Ödülü:** \`+${settings.guessRewardPoints} ${ECONOMY_CONFIG.currencyName}\``,
          `> ⏱️ **Otomatik Aralık:** \`${intervalMinutes} dakika\``,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep(false))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '-# Hemen başlatmak için `/etkinlik sayi-tahmini`, ayar için `/etkinlik-ayar` komutlarını kullan.',
      ),
    );
}
