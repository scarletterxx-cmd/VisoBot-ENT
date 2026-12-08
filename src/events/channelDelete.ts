import { Events } from 'discord.js';
import type { VisoClient } from '../client/VisoClient.js';
import type { BotEvent } from '../types/command.js';
import { logger } from '../utils/logger.js';

export const channelDeleteEvent: BotEvent<Events.ChannelDelete> = {
  name: Events.ChannelDelete,
  async execute(channel) {
    if (channel.isDMBased()) return;

    const client = channel.client as VisoClient;
    const existing = await client.rooms.getRoomByChannel(channel.id);
    if (!existing) return;

    await client.rooms.removeRoomRecord(channel.id);
    logger.info(
      { channelId: channel.id, guildId: existing.guildId, ownerId: existing.ownerId },
      'Cleaned up private room record after manual channel deletion',
    );
  },
};

export default channelDeleteEvent;
