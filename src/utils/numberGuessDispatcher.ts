import type { VisoClient } from '../client/VisoClient.js';
import { ECONOMY_CONFIG } from '../config/economy.js';
import { buildNumberGuessStartCard, buildNumberGuessTimeoutCard } from './eventUi.js';
import { logger } from './logger.js';
import { v2Payload } from './ui.js';

export type LaunchNumberGuessResult =
  | {
      ok: true;
      channelId: string;
      endsAtMs: number;
      min: number;
      max: number;
      rewardPoints: number;
    }
  | { ok: false; message: string };

export async function launchNumberGuessRound(
  client: VisoClient,
  guildId: string,
  channelId: string,
  overrides?: {
    min?: number;
    max?: number;
    rewardPoints?: number;
    durationMs?: number;
  },
): Promise<LaunchNumberGuessResult> {
  const settings = await client.engagement.getGuildSettings(guildId);
  const min = overrides?.min ?? settings.guessMin;
  const max = overrides?.max ?? settings.guessMax;
  const rewardPoints = overrides?.rewardPoints ?? settings.guessRewardPoints;
  const durationMs = overrides?.durationMs ?? ECONOMY_CONFIG.numberGuess.roundDurationMs;

  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel || !channel.isTextBased() || !('send' in channel)) {
    return {
      ok: false,
      message: `<#${channelId}> kanalına erişilemiyor veya metin kanalı değil.`,
    };
  }

  const started = client.numberGuess.startRound({
    guildId,
    channelId,
    min,
    max,
    rewardPoints,
    durationMs,
    onTimeout: (round) => {
      const timeoutCard = buildNumberGuessTimeoutCard({
        secret: round.secret,
        attempts: round.attempts,
      });
      void channel.send(v2Payload(timeoutCard)).catch((err: unknown) => {
        logger.warn({ err, channelId }, 'Failed to send number guess timeout card');
      });
    },
  });

  if (!started.ok) {
    return {
      ok: false,
      message:
        started.reason === 'ALREADY_ACTIVE'
          ? `Şu anda <#${started.existingChannelId}> kanalında devam eden bir sayı tahmini turu zaten var.`
          : 'Minimum sayı, maksimum sayıdan küçük olmalıdır.',
    };
  }

  try {
    await channel.send({
      ...v2Payload(
        buildNumberGuessStartCard({
          min: started.round.min,
          max: started.round.max,
          rewardPoints: started.round.rewardPoints,
          endsAtMs: started.round.endsAtMs,
          mentionRoleId: settings.eventRoleId,
        }),
      ),
      allowedMentions: settings.eventRoleId ? { roles: [settings.eventRoleId] } : { roles: [] },
    });
  } catch (err) {
    logger.warn({ err, channelId }, 'Failed to post number guess start card');
    return {
      ok: false,
      message: `<#${channelId}> kanalına etkinlik mesajı gönderilemedi; bot yetkilerini kontrol et.`,
    };
  }

  return {
    ok: true,
    channelId,
    endsAtMs: started.round.endsAtMs,
    min: started.round.min,
    max: started.round.max,
    rewardPoints: started.round.rewardPoints,
  };
}

export async function rescheduleGuildNumberGuess(
  client: VisoClient,
  guildId: string,
): Promise<void> {
  const settings = await client.engagement.getGuildSettings(guildId);
  client.numberGuess.scheduleGuildAutoRound(settings, async (targetGuildId) => {
    const latest = await client.engagement.getGuildSettings(targetGuildId);
    if (!latest.guessEnabled || !latest.eventChannelId) return;
    await launchNumberGuessRound(client, targetGuildId, latest.eventChannelId);
  });
}
