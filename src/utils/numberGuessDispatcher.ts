import { randomInt } from 'node:crypto';
import type { Message } from 'discord.js';
import type { VisoClient } from '../client/VisoClient.js';
import { ECONOMY_CONFIG } from '../config/economy.js';
import type { ActiveQuickRound, QuickEventType } from '../services/quickEventService.js';
import {
  buildNumberGuessStartCard,
  buildNumberGuessTimeoutCard,
  buildQuickEventStartCard,
  buildQuickEventTimeoutCard,
  buildWordHintCard,
} from './eventUi.js';
import { logger } from './logger.js';
import { getZonedWeekContext } from './time.js';
import { v2Payload } from './ui.js';

const UNANSWERED_CLEANUP_THRESHOLD = 3;

interface UnansweredEventRecord {
  count: number;
  messageIds: string[];
}

const unansweredByChannel = new Map<string, UnansweredEventRecord>();

function unansweredChannelKey(guildId: string, channelId: string): string {
  return `${guildId}:${channelId}`;
}

export function resetUnansweredEventStreak(guildId: string, channelId: string): void {
  unansweredByChannel.delete(unansweredChannelKey(guildId, channelId));
}

export async function recordUnansweredEventAndMaybeCleanup(
  client: VisoClient,
  guildId: string,
  channelId: string,
  messageIds: string[],
): Promise<{ cleaned: boolean; deletedCount: number }> {
  const key = unansweredChannelKey(guildId, channelId);
  const current = unansweredByChannel.get(key) ?? { count: 0, messageIds: [] };
  const nextCount = current.count + 1;
  const nextIds = [...current.messageIds, ...messageIds.filter(Boolean)];

  if (nextCount < UNANSWERED_CLEANUP_THRESHOLD) {
    unansweredByChannel.set(key, { count: nextCount, messageIds: nextIds });
    return { cleaned: false, deletedCount: 0 };
  }

  unansweredByChannel.delete(key);
  let deletedCount = 0;
  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (channel && channel.isTextBased() && 'messages' in channel) {
    for (const msgId of nextIds) {
      const ok = await channel.messages
        .delete(msgId)
        .then(() => true)
        .catch(() => false);
      if (ok) deletedCount += 1;
    }
  }

  logger.info(
    { guildId, channelId, deletedCount, trackedCount: nextIds.length },
    'Deleted messages from 3 consecutive unanswered events',
  );
  return { cleaned: true, deletedCount };
}

export function isWithinQuietHours(hour: number, startHour: number, endHour: number): boolean {
  if (startHour === endHour) return false;
  if (startHour < endHour) {
    return hour >= startHour && hour < endHour;
  }
  return hour >= startHour || hour < endHour;
}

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

export type LaunchQuickEventResult =
  | {
      ok: true;
      channelId: string;
      round: ActiveQuickRound;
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
    mentionRole?: boolean;
  },
): Promise<LaunchNumberGuessResult> {
  const existingQuick = client.quickEvents.getActiveRound(guildId);
  if (existingQuick) {
    return {
      ok: false,
      message: `Şu anda <#${existingQuick.channelId}> kanalında devam eden bir etkinlik zaten var.`,
    };
  }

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

  const roundMessageIds: string[] = [];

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
      void (async () => {
        const timeoutMsg = await channel.send(v2Payload(timeoutCard)).catch((err: unknown) => {
          logger.warn({ err, channelId }, 'Failed to send number guess timeout card');
          return null;
        });
        if (timeoutMsg) roundMessageIds.push(timeoutMsg.id);
        await recordUnansweredEventAndMaybeCleanup(client, guildId, channelId, roundMessageIds);
      })();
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

  const effectiveRoleId = (overrides?.mentionRole ?? true) ? settings.eventRoleId : null;

  try {
    const startMsg = await channel.send({
      ...v2Payload(
        buildNumberGuessStartCard({
          min: started.round.min,
          max: started.round.max,
          rewardPoints: started.round.rewardPoints,
          endsAtMs: started.round.endsAtMs,
          mentionRoleId: effectiveRoleId,
        }),
        false,
        { allowNotifications: Boolean(effectiveRoleId) },
      ),
      allowedMentions: effectiveRoleId
        ? { parse: [], roles: [effectiveRoleId] }
        : { parse: [], users: [], roles: [] },
    });
    roundMessageIds.push(startMsg.id);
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

export async function launchQuickEventRound(
  client: VisoClient,
  guildId: string,
  channelId: string,
  type: QuickEventType,
  overrides?: {
    rewardPoints?: number;
    durationMs?: number;
    mentionRole?: boolean;
  },
): Promise<LaunchQuickEventResult> {
  const existingGuess = client.numberGuess.getActiveRound(guildId);
  if (existingGuess) {
    return {
      ok: false,
      message: `Şu anda <#${existingGuess.channelId}> kanalında devam eden bir Sayı Tahmini turu zaten var.`,
    };
  }

  const settings = await client.engagement.getGuildSettings(guildId);
  const rewardPoints =
    overrides?.rewardPoints ??
    settings.guessRewardPoints ??
    ECONOMY_CONFIG.quickEvents.defaultRewardPoints;
  const durationMs = overrides?.durationMs ?? ECONOMY_CONFIG.quickEvents.roundDurationMs;

  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel || !channel.isTextBased() || !('send' in channel)) {
    return {
      ok: false,
      message: `<#${channelId}> kanalına erişilemiyor veya metin kanalı değil.`,
    };
  }

  const effectiveRoleId = (overrides?.mentionRole ?? true) ? settings.eventRoleId : null;
  let startMessagePromise: Promise<Message | null> | null = null;
  const roundMessageIds: string[] = [];

  const started = client.quickEvents.startRound({
    guildId,
    channelId,
    type,
    rewardPoints,
    durationMs,
    onHint: (round, hintText) => {
      const hintCard = buildWordHintCard({
        scrambled: round.scrambled,
        category: round.category,
        hintText,
        endsAtMs: round.endsAtMs,
      });
      void channel
        .send(v2Payload(hintCard))
        .then((msg) => {
          roundMessageIds.push(msg.id);
        })
        .catch((err: unknown) => {
          logger.debug({ err, channelId }, 'Failed to send scramble hint card');
        });
    },
    onTimeout: (round) => {
      void (async () => {
        if (round.type === 'bilgi' && startMessagePromise) {
          const startMsg = await startMessagePromise;
          if (startMsg) {
            await startMsg
              .edit({
                components: [
                  buildQuickEventStartCard(round, {
                    mentionRoleId: effectiveRoleId,
                    disabledButtons: true,
                    revealCorrectIndex: round.correctIndex,
                  }),
                ],
              })
              .catch(() => {});
          }
        }
        const timeoutCard = buildQuickEventTimeoutCard(round);
        const timeoutMsg = await channel.send(v2Payload(timeoutCard)).catch((err: unknown) => {
          logger.warn({ err, channelId }, 'Failed to send quick event timeout card');
          return null;
        });
        if (timeoutMsg) roundMessageIds.push(timeoutMsg.id);
        await recordUnansweredEventAndMaybeCleanup(client, guildId, channelId, roundMessageIds);
      })();
    },
  });

  if (!started.ok) {
    return {
      ok: false,
      message: `Şu anda <#${started.existingChannelId}> kanalında devam eden bir etkinlik zaten var.`,
    };
  }

  try {
    startMessagePromise = channel
      .send({
        ...v2Payload(
          buildQuickEventStartCard(started.round, {
            mentionRoleId: effectiveRoleId,
          }),
          false,
          { allowNotifications: Boolean(effectiveRoleId) },
        ),
        allowedMentions: effectiveRoleId
          ? { parse: [], roles: [effectiveRoleId] }
          : { parse: [], users: [], roles: [] },
      })
      .catch((err: unknown) => {
        logger.warn({ err, channelId }, 'Failed to post quick event start card');
        return null;
      });
    const sent = await startMessagePromise;
    if (!sent) {
      return {
        ok: false,
        message: `<#${channelId}> kanalına etkinlik mesajı gönderilemedi; bot yetkilerini kontrol et.`,
      };
    }
    roundMessageIds.push(sent.id);
  } catch (err) {
    logger.warn({ err, channelId }, 'Failed to post quick event start card');
    return {
      ok: false,
      message: `<#${channelId}> kanalına etkinlik mesajı gönderilemedi; bot yetkilerini kontrol et.`,
    };
  }

  return {
    ok: true,
    channelId,
    round: started.round,
  };
}

const ALL_EVENT_TYPES = ['sayi-tahmini', 'kelime', 'matematik', 'bilgi'] as const;

export async function launchRandomEventRound(
  client: VisoClient,
  guildId: string,
  channelId: string,
  options?: { rewardPoints?: number; mentionRole?: boolean },
) {
  const chosen = ALL_EVENT_TYPES[randomInt(ALL_EVENT_TYPES.length)]!;
  if (chosen === 'sayi-tahmini') {
    return launchNumberGuessRound(client, guildId, channelId, {
      ...(options?.rewardPoints !== undefined ? { rewardPoints: options.rewardPoints } : {}),
      ...(options?.mentionRole !== undefined ? { mentionRole: options.mentionRole } : {}),
    });
  }
  return launchQuickEventRound(client, guildId, channelId, chosen, {
    ...(options?.rewardPoints !== undefined ? { rewardPoints: options.rewardPoints } : {}),
    ...(options?.mentionRole !== undefined ? { mentionRole: options.mentionRole } : {}),
  });
}

export async function rescheduleGuildNumberGuess(
  client: VisoClient,
  guildId: string,
): Promise<void> {
  const settings = await client.engagement.getGuildSettings(guildId);
  client.numberGuess.scheduleGuildAutoRound(settings, async (targetGuildId) => {
    const latest = await client.engagement.getGuildSettings(targetGuildId);
    if (!latest.guessEnabled || !latest.eventChannelId) return;

    // #29 Quiet Hours guard (default 00:00 - 08:00 Europe/Istanbul)
    if (latest.eventQuietHoursEnabled) {
      const { hour } = getZonedWeekContext(Date.now(), 'Europe/Istanbul');
      if (isWithinQuietHours(hour, latest.eventQuietStartHour, latest.eventQuietEndHour)) {
        logger.debug({ guildId: targetGuildId, hour }, 'Skipping auto event during quiet hours');
        return;
      }
    }

    if (latest.autoEventMode === 'guess_only') {
      await launchNumberGuessRound(client, targetGuildId, latest.eventChannelId);
    } else {
      await launchRandomEventRound(client, targetGuildId, latest.eventChannelId);
    }
  });
}
