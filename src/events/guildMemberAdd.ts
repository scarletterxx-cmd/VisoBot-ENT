import { Events } from 'discord.js';
import type { VisoClient } from '../client/VisoClient.js';
import type { BotEvent } from '../types/command.js';
import { logger } from '../utils/logger.js';
import { v2Payload } from '../utils/ui.js';
import { buildWelcomeCard } from '../utils/welcomeUi.js';

export const guildMemberAddEvent: BotEvent<Events.GuildMemberAdd> = {
  name: Events.GuildMemberAdd,
  async execute(member) {
    if (member.user.bot) return;

    const client = member.client as VisoClient;
    const settings = await client.engagement.getGuildSettings(member.guild.id);
    if (!settings.welcomeEnabled) return;

    let assignedRoleId: string | null = null;
    if (settings.welcomeAutoRoleId) {
      try {
        await member.roles.add(settings.welcomeAutoRoleId, 'VisoBot Hoş Geldin otomatik rolü');
        assignedRoleId = settings.welcomeAutoRoleId;
      } catch (err) {
        logger.warn(
          { err, guildId: member.guild.id, userId: member.id, roleId: settings.welcomeAutoRoleId },
          'Failed to assign welcome auto-role',
        );
      }
    }

    if (!settings.welcomeChannelId) return;

    try {
      const channel = await member.guild.channels
        .fetch(settings.welcomeChannelId)
        .catch(() => null);
      if (!channel || !channel.isTextBased() || !('send' in channel)) return;

      const card = buildWelcomeCard({
        userId: member.id,
        displayName: member.displayName,
        avatarUrl: member.user.displayAvatarURL({ size: 256 }),
        serverName: member.guild.name,
        memberCount: member.guild.memberCount,
        accountCreatedAtMs: member.user.createdTimestamp,
        messageTemplate: settings.welcomeMessage,
        autoRoleId: assignedRoleId,
      });

      await channel.send({
        ...v2Payload(card, false, { allowNotifications: true }),
        allowedMentions: { users: [member.id] },
      });
    } catch (err) {
      logger.warn(
        { err, guildId: member.guild.id, channelId: settings.welcomeChannelId },
        'Failed to send welcome card',
      );
    }
  },
};

export default guildMemberAddEvent;
