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
  TextDisplayBuilder,
  ThumbnailBuilder,
} from 'discord.js';
import { ECONOMY_CONFIG } from '../config/economy.js';
import type { GuildSettings } from '../services/engagementService.js';
import { UI_COLORS } from './ui.js';

function sep(divider = true): SeparatorBuilder {
  return new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(divider);
}

export function buildStarboardCard(params: {
  emoji: string;
  starCount: number;
  authorId: string;
  authorDisplayName: string;
  authorAvatarUrl: string;
  sourceChannelId: string;
  messageUrl: string;
  content: string;
  imageUrl?: string | null;
  createdAtMs: number;
  rewardedPoints?: number;
}): ContainerBuilder {
  const createdUnix = Math.floor(params.createdAtMs / 1000);
  const trimmed = params.content.trim();
  const body = trimmed
    ? trimmed.length > 1500
      ? `${trimmed.slice(0, 1497)}...`
      : trimmed
    : '*[Görsel / Ek paylaşıldı]*';

  const container = new ContainerBuilder()
    .setAccentColor(UI_COLORS.gold)
    .addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            [
              `## ${params.emoji} ${params.starCount}  •  Efsane Anlar`,
              `👤 <@${params.authorId}> (**${params.authorDisplayName}**) • <#${params.sourceChannelId}> • <t:${createdUnix}:R>`,
            ].join('\n'),
          ),
        )
        .setThumbnailAccessory(new ThumbnailBuilder().setURL(params.authorAvatarUrl)),
    )
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(body));

  if (params.imageUrl) {
    container.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(params.imageUrl)),
    );
  }

  container.addActionRowComponents(
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setStyle(ButtonStyle.Link)
        .setLabel('Mesaja Git')
        .setEmoji('🔗')
        .setURL(params.messageUrl),
    ),
  );

  if (params.rewardedPoints && params.rewardedPoints > 0) {
    container
      .addSeparatorComponents(sep(false))
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `-# 💎 Mesaj sahibi Starboard ödülü olarak +${params.rewardedPoints} ${ECONOMY_CONFIG.currencyName} kazandı!`,
        ),
      );
  }

  return container;
}

export function buildStarboardConfigCard(settings: GuildSettings): ContainerBuilder {
  const channelText = settings.starboardChannelId
    ? `<#${settings.starboardChannelId}>`
    : '`Ayarlı değil (/starboard-ayar ayarla)`';

  return new ContainerBuilder()
    .setAccentColor(UI_COLORS.gold)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `## ⭐ Starboard (Efsane Anlar) Ayarları`,
          `Yeterli yıldız alan mesajların arşivlenme kuralları:`,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `> ⭐ **Durum:** ${settings.starboardEnabled ? '✅ Açık' : '❌ Kapalı'}`,
          `> 📢 **Starboard Kanalı:** ${channelText}`,
          `> 🔢 **Gereken Tepki Eşiği:** \`${settings.starboardThreshold}\` *(yazar hariç)*`,
          `> 🎯 **Tepki Emojisi:** ${settings.starboardEmoji}`,
          `> 💎 **Mesaj Sahibi Ödülü:** \`+${settings.starboardRewardPoints} ${ECONOMY_CONFIG.currencyName}\``,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep(false))
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId('starboardayar:toggle')
          .setLabel(settings.starboardEnabled ? 'Starboard: Açık' : 'Starboard: Kapalı')
          .setEmoji('⭐')
          .setStyle(settings.starboardEnabled ? ButtonStyle.Success : ButtonStyle.Secondary),
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '-# Düzenlemek için `/starboard-ayar ayarla` komutunu kullanabilirsin.',
      ),
    );
}
