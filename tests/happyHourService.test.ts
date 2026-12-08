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

  it('triggers after 5 distinct chatters within 1 minute and awards +5 VisoPuan once per participant', async () => {
    vi.useFakeTimers();
    let nowMs = Date.UTC(2026, 5, 1, 12, 0, 0);
    vi.setSystemTime(nowMs);

    const repo = new SqliteRepository(createDatabase(':memory:'));
    const engagement = new EngagementService(repo, { now: () => nowMs });
    const happyHour = new HappyHourService(engagement, { now: () => nowMs });
    cleanups.push(async () => {
      happyHour.dispose();
      await repo.close();
    });

    const onEnd = vi.fn();
    const guildId = 'g1';
    const channelId = 'c1';

    for (let i = 0; i < 4; i += 1) {
      nowMs += 2000;
      const res = await happyHour.handleMessage({ guildId, channelId, userId: 'u1', onEnd });
      expect(res.type).toBe('none');
    }

    for (const uid of ['u2', 'u3', 'u4']) {
      nowMs += 2000;
      const res = await happyHour.handleMessage({ guildId, channelId, userId: uid, onEnd });
      expect(res.type).toBe('none');
    }

    nowMs += 2000;
    const started = await happyHour.handleMessage({ guildId, channelId, userId: 'u5', onEnd });
    expect(started).toMatchObject({
      type: 'started',
      triggerCount: 5,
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
