import type { Client, User } from 'discord.js';
import type { RepTagKey } from '../config/economy.js';
import { logger } from './logger.js';
import { buildRepCard, v2Payload } from './ui.js';

export async function dispatchRepLog(params: {
  client: Client;
  logChannelId: string | null;
  fromUser: User;
  toUser: User;
  awardedPoints: number;
  recipientRepCount: number;
  recipientVisoPoints: number;
  reason: string | null;
  tag: RepTagKey | null;
  sourceChannelId: string;
  sourceLabel: string;
}): Promise<void> {
  if (!params.logChannelId || params.logChannelId === params.sourceChannelId) return;

  try {
    const channel = await params.client.channels.fetch(params.logChannelId);
    if (!channel || !channel.isTextBased() || !('send' in channel)) return;

    const card = buildRepCard({
      fromUserId: params.fromUser.id,
      toUserId: params.toUser.id,
      toAvatarUrl: params.toUser.displayAvatarURL(),
      awardedPoints: params.awardedPoints,
      recipientRepCount: params.recipientRepCount,
      recipientVisoPoints: params.recipientVisoPoints,
      reason: params.reason,
      tag: params.tag,
      sourceLabel: `${params.sourceLabel} • Kanal: <#${params.sourceChannelId}>`,
    });

    await channel.send({
      ...v2Payload(card),
      allowedMentions: { users: [] },
    });
  } catch (err) {
    logger.warn({ err, logChannelId: params.logChannelId }, 'Failed to send rep log message');
  }
}
