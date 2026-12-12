import { Events } from 'discord.js';
import type { VisoClient } from '../client/VisoClient.js';
import type { BotEvent } from '../types/command.js';
import { logger } from '../utils/logger.js';
import { v2Payload } from '../utils/ui.js';
import { buildBoostCard } from '../utils/welcomeUi.js';

export const guildMemberUpdateEvent: BotEvent<Events.GuildMemberUpdate> = {
  name: Events.GuildMemberUpdate,
  async execute(oldMember, newMember) {
    if (newMember.user.bot) return;

    const justBoosted =
      !oldMember.premiumSinceTimestamp && Boolean(newMember.premiumSinceTimestamp);
    if (!justBoosted) return;

    const client = newMember.client as VisoClient;
    const settings = await client.engagement.getGuildSettings(newMember.guild.id);
    if (!settings.boostEnabled) return;

    const rewardPoints = Math.max(0, settings.boostRewardPoints);
    let totalVisoPoints: number;

    if (rewardPoints > 0) {
      totalVisoPoints = await client.engagement.awardBonusPoints(
        newMember.guild.id,
        newMember.id,
        rewardPoints,
        'server_boost',
      );
    } else {
      const profile = await client.engagement.getProfile(newMember.guild.id, newMember.id);
      totalVisoPoints = profile.visoPoints;
    }

    const targetChannelId =
      settings.boostChannelId ?? settings.welcomeChannelId ?? settings.mainChatChannelId;
    if (!targetChannelId) return;

    try {
      const channel = await newMember.guild.channels.fetch(targetChannelId).catch(() => null);
      if (!channel || !channel.isTextBased() || !('send' in channel)) return;

      const card = buildBoostCard({
        userId: newMember.id,
        displayName: newMember.displayName,
        avatarUrl: newMember.user.displayAvatarURL({ size: 256 }),
        serverName: newMember.guild.name,
        memberCount: newMember.guild.memberCount,
        boostCount: newMember.guild.premiumSubscriptionCount ?? 1,
        rewardPoints,
        totalVisoPoints,
        messageTemplate: settings.boostMessage,
      });

      await channel.send({
        ...v2Payload(card, false, { allowNotifications: true }),
        allowedMentions: { users: [newMember.id] },
      });
    } catch (err) {
      logger.warn(
        { err, guildId: newMember.guild.id, channelId: targetChannelId },
        'Failed to send boost reward card',
      );
    }
  },
};

export default guildMemberUpdateEvent;
