import type { Message } from 'discord.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ECONOMY_CONFIG } from '../src/config/economy.js';
import { createDatabase } from '../src/db/database.js';
import { SqliteRepository } from '../src/db/sqliteRepository.js';
import { EngagementService } from '../src/services/engagementService.js';
import {
  isEligibleVoiceState,
  VoiceActivityService,
} from '../src/services/voiceActivityService.js';
import { scheduleMessagesDeletion } from '../src/utils/messageCleanup.js';
import { buildRepCardPayload } from '../src/utils/ui.js';

const GUILD_ID = 'guild-voice';
const CHANNEL_ID = 'vc-1';

describe('VoiceActivityService & Rep Card payload', () => {
  const cleanups: Array<() => Promise<void> | void> = [];

  afterEach(async () => {
    vi.useRealTimers();
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
  });

  it('filters out bots, AFK channels, and deafened users in isEligibleVoiceState', () => {
    expect(
      isEligibleVoiceState({
        isBot: false,
        channelId: 'vc-1',
        afkChannelId: 'vc-afk',
        selfDeaf: false,
        serverDeaf: false,
      }),
    ).toBe(true);

    expect(
      isEligibleVoiceState({
        isBot: true,
        channelId: 'vc-1',
        afkChannelId: 'vc-afk',
        selfDeaf: false,
        serverDeaf: false,
      }),
    ).toBe(false);

    expect(
      isEligibleVoiceState({
        isBot: false,
        channelId: 'vc-afk',
        afkChannelId: 'vc-afk',
        selfDeaf: false,
        serverDeaf: false,
      }),
    ).toBe(false);

    expect(
      isEligibleVoiceState({
        isBot: false,
        channelId: 'vc-1',
        afkChannelId: 'vc-afk',
        selfDeaf: true,
        serverDeaf: false,
      }),
    ).toBe(false);
  });

  it('triggers Voice Happy Hour only at xx:00 with 30% chance when 4+ eligible members are present', async () => {
    vi.useFakeTimers();
    // 18:15 UTC -> 21:15 Europe/Istanbul (not xx:00)
    let nowMs = Date.UTC(2026, 2, 1, 18, 15, 0);
    let randomValue = 0.1; // within 30%

    const repo = new SqliteRepository(createDatabase(':memory:'));
    cleanups.push(() => repo.close());

    const engagement = new EngagementService(repo, { now: () => nowMs });
    const voiceActivity = new VoiceActivityService(engagement, {
      now: () => nowMs,
      random: () => randomValue,
      timeZone: 'Europe/Istanbul',
    });
    cleanups.push(() => voiceActivity.dispose());

    const settings = await engagement.getGuildSettings(GUILD_ID);
    const onEnd = vi.fn();

    // Off-hour (xx:15): never triggers even with 4 members and low roll
    const offHour = await voiceActivity.evaluateHappyHourPresence({
      guildId: GUILD_ID,
      channelId: CHANNEL_ID,
      eligibleUserIds: ['u1', 'u2', 'u3', 'u4'],
      settings,
      onEnd,
    });
    expect(offHour).toEqual({ type: 'none' });

    // Top of the hour 22:00 Istanbul (19:00 UTC) with only 3 members: does not trigger or burn roll
    nowMs = Date.UTC(2026, 2, 1, 19, 0, 5);
    const belowThreshold = await voiceActivity.evaluateHappyHourPresence({
      guildId: GUILD_ID,
      channelId: CHANNEL_ID,
      eligibleUserIds: ['u1', 'u2', 'u3'],
      settings,
      onEnd,
    });
    expect(belowThreshold).toEqual({ type: 'none' });

    // Same 22:00 minute, failed roll (0.50 >= 0.30) marks the hour checked
    randomValue = 0.5;
    const failedRoll = await voiceActivity.evaluateHappyHourPresence({
      guildId: GUILD_ID,
      channelId: CHANNEL_ID,
      eligibleUserIds: ['u1', 'u2', 'u3', 'u4'],
      settings,
      onEnd,
    });
    expect(failedRoll).toEqual({ type: 'none' });

    // Re-checking in the same hour 22:00 does NOT roll a second time
    randomValue = 0.05;
    const secondTrySameHour = await voiceActivity.evaluateHappyHourPresence({
      guildId: GUILD_ID,
      channelId: CHANNEL_ID,
      eligibleUserIds: ['u1', 'u2', 'u3', 'u4'],
      settings,
      onEnd,
    });
    expect(secondTrySameHour).toEqual({ type: 'none' });

    // Next hour 23:00 Istanbul (20:00 UTC) with winning roll (0.20 < 0.30): starts!
    nowMs = Date.UTC(2026, 2, 1, 20, 0, 5);
    randomValue = 0.2;
    const started = await voiceActivity.evaluateHappyHourPresence({
      guildId: GUILD_ID,
      channelId: CHANNEL_ID,
      eligibleUserIds: ['u1', 'u2', 'u3', 'u4'],
      settings,
      onEnd,
    });
    expect(started.type).toBe('started');
    if (started.type === 'started') {
      expect(started.winnerIds).toEqual(['u1', 'u2', 'u3', 'u4']);
      expect(started.rewardPoints).toBe(ECONOMY_CONFIG.voice.happyHourRewardPoints);
    }

    // Late joiner during active window (23:01) gets rewarded once
    nowMs += 60_000;
    const joiner = await voiceActivity.evaluateHappyHourPresence({
      guildId: GUILD_ID,
      channelId: CHANNEL_ID,
      eligibleUserIds: ['u1', 'u5'],
      settings,
      onEnd,
    });
    expect(joiner).toEqual({
      type: 'rewarded_new',
      newlyRewardedIds: ['u5'],
      rewardPoints: ECONOMY_CONFIG.voice.happyHourRewardPoints,
    });

    const u1Profile = await engagement.getProfile(GUILD_ID, 'u1');
    const u5Profile = await engagement.getProfile(GUILD_ID, 'u5');
    expect(u1Profile.visoPoints).toBe(ECONOMY_CONFIG.voice.happyHourRewardPoints);
    expect(u5Profile.visoPoints).toBe(ECONOMY_CONFIG.voice.happyHourRewardPoints);

    // Advance timer to end session
    nowMs += ECONOMY_CONFIG.voice.happyHourDurationMs;
    await vi.advanceTimersByTimeAsync(ECONOMY_CONFIG.voice.happyHourDurationMs);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('builds Rep Card payload with attachment when base64 image data is provided', () => {
    const samplePngBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2Z0AAAAASUVORK5CYII=';

    const payload = buildRepCardPayload({
      fromUserId: 'u1',
      toUserId: 'u2',
      toDisplayName: 'Tester',
      toAvatarUrl: 'https://cdn.discordapp.com/embed/avatars/0.png',
      awardedPoints: 3,
      recipientRepCount: 5,
      recipientVisoPoints: 15,
      reason: 'Çok yardımcı',
      tag: 'yardim',
      repCardMessage: 'Teşekkürler dostum!',
      repCardImageData: `data:image/png;base64,${samplePngBase64}`,
      includeProfileButton: true,
    });

    expect(payload.components).toHaveLength(1);
    expect(payload.files).toHaveLength(1);
  });

  it('schedules deletion of Happy Hour messages 5 minutes after completion', async () => {
    vi.useFakeTimers();
    const deleteStart = vi.fn().mockResolvedValue(undefined);
    const deleteEnd = vi.fn().mockResolvedValue(undefined);
    const startMsg = { id: 'm1', channelId: 'c1', delete: deleteStart } as unknown as Message;
    const endMsg = { id: 'm2', channelId: 'c1', delete: deleteEnd } as unknown as Message;
    const registry = new Set<ReturnType<typeof setTimeout>>();

    scheduleMessagesDeletion(
      [startMsg, endMsg, null],
      ECONOMY_CONFIG.happyHour.messageDeleteDelayMs,
      registry,
    );

    expect(registry.size).toBe(1);
    await vi.advanceTimersByTimeAsync(ECONOMY_CONFIG.happyHour.messageDeleteDelayMs - 1000);
    expect(deleteStart).not.toHaveBeenCalled();
    expect(deleteEnd).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1000);
    expect(deleteStart).toHaveBeenCalledTimes(1);
    expect(deleteEnd).toHaveBeenCalledTimes(1);
    expect(registry.size).toBe(0);
  });
});
