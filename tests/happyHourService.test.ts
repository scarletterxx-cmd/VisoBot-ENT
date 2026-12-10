import { afterEach, describe, expect, it, vi } from 'vitest';
import { ECONOMY_CONFIG } from '../src/config/economy.js';
import { createDatabase } from '../src/db/database.js';
import { SqliteRepository } from '../src/db/sqliteRepository.js';
import { EngagementService } from '../src/services/engagementService.js';
import { HappyHourService } from '../src/services/happyHourService.js';

describe('HappyHourService', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    vi.useRealTimers();
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
  });

  it('rolls 8% once per minute when 3 distinct chatters speak and awards +5 VisoPuan once per participant', async () => {
    vi.useFakeTimers();
    let nowMs = Date.UTC(2026, 5, 1, 12, 0, 5);
    let randomValue = 0.5; // fails 8% roll
    vi.setSystemTime(nowMs);

    const repo = new SqliteRepository(createDatabase(':memory:'));
    const engagement = new EngagementService(repo, { now: () => nowMs });
    const happyHour = new HappyHourService(engagement, {
      now: () => nowMs,
      random: () => randomValue,
    });
    cleanups.push(async () => {
      happyHour.dispose();
      await repo.close();
    });

    const onEnd = vi.fn();
    const guildId = 'g1';
    const channelId = 'c1';

    // Repeated messages from the same user do not reach 3 distinct users
    for (let i = 0; i < 4; i += 1) {
      nowMs += 1000;
      const res = await happyHour.handleMessage({ guildId, channelId, userId: 'u1', onEnd });
      expect(res.type).toBe('none');
    }

    // 2nd and 3rd distinct users in minute 12:00 -> triggers 1 roll (0.5 >= 0.08 fails)
    nowMs += 1000;
    expect((await happyHour.handleMessage({ guildId, channelId, userId: 'u2', onEnd })).type).toBe(
      'none',
    );
    nowMs += 1000;
    expect((await happyHour.handleMessage({ guildId, channelId, userId: 'u3', onEnd })).type).toBe(
      'none',
    );

    // 4th distinct user in the SAME minute 12:00 does NOT re-roll even if random is low
    randomValue = 0.01;
    nowMs += 1000;
    expect((await happyHour.handleMessage({ guildId, channelId, userId: 'u4', onEnd })).type).toBe(
      'none',
    );
    expect(happyHour.isActive(guildId, channelId)).toBe(false);

    // Next minute 12:01 -> counter resets, 3 distinct users roll 8% once and succeed (0.01 < 0.08)
    nowMs = Date.UTC(2026, 5, 1, 12, 1, 5);
    expect((await happyHour.handleMessage({ guildId, channelId, userId: 'u1', onEnd })).type).toBe(
      'none',
    );
    nowMs += 2000;
    expect((await happyHour.handleMessage({ guildId, channelId, userId: 'u2', onEnd })).type).toBe(
      'none',
    );
    nowMs += 2000;
    const started = await happyHour.handleMessage({ guildId, channelId, userId: 'u3', onEnd });
    expect(started).toMatchObject({
      type: 'started',
      triggerCount: 3,
      rewardPoints: ECONOMY_CONFIG.happyHour.rewardPoints,
    });
    expect(happyHour.isActive(guildId, channelId)).toBe(true);

    nowMs += 5000;
    const rewardU1 = await happyHour.handleMessage({ guildId, channelId, userId: 'u1', onEnd });
    expect(rewardU1).toEqual({ type: 'rewarded', awardedPoints: 5, totalVisoPoints: 5 });

    nowMs += 5000;
    const repeatU1 = await happyHour.handleMessage({ guildId, channelId, userId: 'u1', onEnd });
    expect(repeatU1).toEqual({ type: 'none' });

    const rewardU6 = await happyHour.handleMessage({ guildId, channelId, userId: 'u6', onEnd });
    expect(rewardU6).toEqual({ type: 'rewarded', awardedPoints: 5, totalVisoPoints: 5 });

    nowMs += 60_000;
    vi.advanceTimersByTime(60_000);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledWith(['u1', 'u6']);
    expect(happyHour.isActive(guildId, channelId)).toBe(false);
  });
});
