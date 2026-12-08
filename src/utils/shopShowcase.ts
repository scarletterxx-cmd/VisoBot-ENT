import type { VisoClient } from '../client/VisoClient.js';
import { logger } from './logger.js';
import { buildPublicShopShowcaseCard } from './shopUi.js';
import { v2Payload } from './ui.js';

/**
 * Posts or updates the permanent public shop showcase message in the guild's configured shop channel.
 */
export async function syncPublicShopMessage(
  client: VisoClient,
  guildId: string,
  options?: { forceRepost?: boolean },
): Promise<{ ok: boolean; channelId?: string; messageUrl?: string; error?: string }> {
  const settings = await client.engagement.getGuildSettings(guildId);
  if (!settings.shopChannelId) {
    return { ok: false, error: 'Sabit mağaza kanalı ayarlı değil.' };
  }

  const guild = await client.guilds.fetch(guildId).catch(() => null);
  if (!guild) return { ok: false, error: 'Sunucu bulunamadı.' };

  const channel = await guild.channels.fetch(settings.shopChannelId).catch(() => null);
  if (!channel || !channel.isTextBased() || !('send' in channel)) {
    return {
      ok: false,
      error: `<#${settings.shopChannelId}> kanalı metin kanalı değil veya erişilemiyor.`,
    };
  }

  const items = await client.shop.getItems(guildId);
  const card = buildPublicShopShowcaseCard(settings, items, guild.iconURL() ?? undefined);

  if (settings.shopMessageId && !options?.forceRepost) {
    const existingMsg = await channel.messages.fetch(settings.shopMessageId).catch(() => null);
    if (existingMsg) {
      try {
        await existingMsg.edit({ components: [card] });
        return { ok: true, channelId: channel.id, messageUrl: existingMsg.url };
      } catch (err) {
        logger.warn({ err, guildId }, 'Failed to edit existing shop showcase message');
      }
    }
  }

  try {
    const sent = await channel.send({
      ...v2Payload(card),
      allowedMentions: { roles: [], users: [] },
    });
    await client.engagement.updateGuildSettings(guildId, { shopMessageId: sent.id });
    return { ok: true, channelId: channel.id, messageUrl: sent.url };
  } catch (err) {
    logger.warn({ err, channelId: channel.id }, 'Failed to post public shop showcase message');
    return {
      ok: false,
      error: `<#${channel.id}> kanalına mağaza mesajı gönderilemedi; bot yetkilerini kontrol et.`,
    };
  }
}
