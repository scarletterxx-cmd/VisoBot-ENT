import { ActivityType, Events } from 'discord.js';
import type { VisoClient } from '../client/VisoClient.js';
import { refreshControlPanelMessage } from '../commands/rooms/oda.js';
import { buildDefaultShopItems, KNOWN_GUILD_DEFAULTS } from '../config/shopCatalog.js';
import type { BotEvent } from '../types/command.js';
import { logger } from '../utils/logger.js';
import { rescheduleGuildNumberGuess } from '../utils/numberGuessDispatcher.js';
import { buildRoomInfoGuideCard } from '../utils/roomUi.js';
import { syncPublicShopMessage } from '../utils/shopShowcase.js';

const PRESENCE_ROTATION = [
  '/yardım • VisoPuan & Localar',
  '/gazete • Haftalık VisoGazete',
  '/mağaza • Visored Star & Özel Rol',
  '/eslesme • Haftalık Eşleşme',
  '/vibe • Akşam Vibe Check',
] as const;

export const clientReadyEvent: BotEvent<Events.ClientReady> = {
  name: Events.ClientReady,
  once: true,
  async execute(readyClient) {
    const client = readyClient as VisoClient;
    logger.info(
      {
        tag: readyClient.user.tag,
        id: readyClient.user.id,
        guilds: readyClient.guilds.cache.size,
      },
      'VisoBot is online and ready',
    );

    let presenceIdx = 0;
    const applyPresence = () => {
      const text = PRESENCE_ROTATION[presenceIdx % PRESENCE_ROTATION.length]!;
      presenceIdx += 1;
      readyClient.user.setActivity(text, { type: ActivityType.Watching });
    };
    applyPresence();
    setInterval(applyPresence, 5 * 60 * 1000).unref();

    for (const guild of client.guilds.cache.values()) {
      await client.shop.seedDefaultItems(buildDefaultShopItems(guild.id));
      await client.shop.migrateDefaultColorPrices(guild.id);
      await client.shop.migrateBalancedEconomyPrices(guild.id);
      if (guild.id === KNOWN_GUILD_DEFAULTS.guildId) {
        const current = await client.engagement.getGuildSettings(guild.id);
        const patch: { mainChatChannelId?: string; shopChannelId?: string } = {};
        if (!current.mainChatChannelId) {
          patch.mainChatChannelId = KNOWN_GUILD_DEFAULTS.mainChatChannelId;
        }
        if (!current.shopChannelId) {
          patch.shopChannelId = KNOWN_GUILD_DEFAULTS.shopChannelId;
        }
        if (Object.keys(patch).length > 0) {
          await client.engagement.updateGuildSettings(guild.id, patch);
        }
      }
    }

    await client.rooms.syncRoomsOnStartup(client);
    for (const room of await client.rooms.getAllRooms()) {
      if (!room.controlMessageId) continue;
      const owner = await client.users.fetch(room.ownerId).catch(() => null);
      await refreshControlPanelMessage(client, room, owner?.displayAvatarURL());
    }
    await client.shop.syncPurchasesOnStartup(client);
    client.voiceActivity.start(client);
    client.weekly.start(client);
    client.gazette.start(client);
    client.blindBuddy.start(client);
    client.vibeCheck.start(client);

    for (const settings of await client.engagement.getAllGuildSettings()) {
      await rescheduleGuildNumberGuess(client, settings.guildId);

      if (settings.shopChannelId) {
        await syncPublicShopMessage(client, settings.guildId);
      }

      if (settings.roomInfoChannelId && settings.roomInfoMessageId) {
        try {
          const guild = await client.guilds.fetch(settings.guildId).catch(() => null);
          if (!guild) continue;
          const channel = await guild.channels.fetch(settings.roomInfoChannelId).catch(() => null);
          if (!channel || !channel.isTextBased()) continue;
          const msg = await channel.messages.fetch(settings.roomInfoMessageId).catch(() => null);
          if (!msg) continue;
          await msg.edit({
            components: [buildRoomInfoGuideCard(settings, guild.iconURL() ?? undefined)],
          });
        } catch (err) {
          logger.debug({ err, guildId: settings.guildId }, 'Could not sync room info message');
        }
      }
    }
  },
};

export default clientReadyEvent;
