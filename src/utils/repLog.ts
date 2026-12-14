import type { Client, User } from 'discord.js';
import type { RepTagKey } from '../config/economy.js';
import { logger } from './logger.js';
import { buildRepCardPayload } from './ui.js';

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
  repCardMessage?: string | null;
  repCardImageUrl?: string | null;
  repCardImageData?: string | null;
  repCardColorHex?: string | null;
  sourceChannelId: string;
  sourceLabel: string;
}): Promise<void> {
  if (!params.logChannelId || params.logChannelId === params.sourceChannelId) return;

  try {
    const channel = await params.client.channels.fetch(params.logChannelId);
    if (!channel || !channel.isTextBased() || !('send' in channel)) return;

    const payload = buildRepCardPayload({
      fromUserId: params.fromUser.id,
      toUserId: params.toUser.id,
      toDisplayName: params.toUser.displayName,
      toAvatarUrl: params.toUser.displayAvatarURL({ size: 512 }),
      awardedPoints: params.awardedPoints,
      recipientRepCount: params.recipientRepCount,
      recipientVisoPoints: params.recipientVisoPoints,
      reason: params.reason,
      tag: params.tag,
      repCardMessage: params.repCardMessage ?? null,
      repCardImageUrl: params.repCardImageUrl ?? null,
      repCardImageData: params.repCardImageData ?? null,
      repCardColorHex: params.repCardColorHex ?? null,
      sourceLabel: `${params.sourceLabel} • Kanal: <#${params.sourceChannelId}>`,
    });

    await channel.send({
      ...payload,
      allowedMentions: { users: [] },
    });
  } catch (err) {
    logger.warn({ err, logChannelId: params.logChannelId }, 'Failed to send rep log message');
  }
}
