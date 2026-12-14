import type { VisoClient } from '../client/VisoClient.js';
import { logger } from './logger.js';
import { buildInfoCard, UI_COLORS, v2Payload } from './ui.js';

export async function dispatchAuditLog(
  client: VisoClient,
  guildId: string,
  params: {
    title: string;
    description: string;
    color?: number;
    footer?: string;
  },
): Promise<void> {
  try {
    if (!client?.engagement) return;
    const settings = await client.engagement.getGuildSettings(guildId);
    if (!settings.auditLogChannelId) return;

    const channel = await client.channels.fetch(settings.auditLogChannelId).catch(() => null);
    if (!channel || !channel.isTextBased() || !('send' in channel)) return;

    const card = buildInfoCard({
      title: params.title,
      description: params.description,
      color: params.color ?? UI_COLORS.brand,
      ...(params.footer ? { footer: params.footer } : {}),
    });

    await channel.send({
      ...v2Payload(card),
      allowedMentions: { parse: [], users: [], roles: [] },
    });
  } catch (err) {
    logger.debug({ err, guildId }, 'Failed dispatching audit log card');
  }
}
