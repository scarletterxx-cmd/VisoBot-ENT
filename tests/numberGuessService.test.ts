import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDatabase } from '../src/db/database.js';
import { SqliteRepository } from '../src/db/sqliteRepository.js';
import { EngagementService } from '../src/services/engagementService.js';
import { NumberGuessService } from '../src/services/numberGuessService.js';

describe('NumberGuessService', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    vi.useRealTimers();
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
  });

  function setup(secret = 42) {
    vi.useFakeTimers();
    let nowMs = Date.UTC(2026, 5, 1, 12, 0, 0);
    vi.setSystemTime(nowMs);

    const repo = new SqliteRepository(createDatabase(':memory:'));
    const engagement = new EngagementService(repo, { now: () => nowMs });
    const numberGuess = new NumberGuessService(engagement, {
      now: () => nowMs,
      randomPick: () => secret,
    });

    cleanups.push(async () => {
      numberGuess.dispose();
      await repo.close();
    });

    return {
      engagement,
      numberGuess,
      advanceMs: (ms: number) => {
        nowMs += ms;
        vi.advanceTimersByTime(ms);
      },
    };
  }

  it('guides players with higher/lower, enforces anti-spam cooldown, and awards VisoPuan on win', async () => {
    const { engagement, numberGuess, advanceMs } = setup(42);
    const onTimeout = vi.fn();

    const started = numberGuess.startRound({
      guildId: 'g1',
      channelId: 'c1',
      min: 1,
      max: 100,
      rewardPoints: 10,
      durationMs: 120_000,
      onTimeout,
    });
    expect(started.ok).toBe(true);

    const dup = numberGuess.startRound({
      guildId: 'g1',
      channelId: 'c2',
      onTimeout,
    });
    expect(dup).toEqual({ ok: false, reason: 'ALREADY_ACTIVE', existingChannelId: 'c1' });

    expect(
      (
        await numberGuess.handleGuess({
          guildId: 'g1',
          channelId: 'c1',
          userId: 'u1',
          content: 'selam',
        })
      ).type,
    ).toBe('none');
    expect(
      (
        await numberGuess.handleGuess({
          guildId: 'g1',
          channelId: 'c1',
          userId: 'u1',
          content: '999',
        })
      ).type,
    ).toBe('none');

    expect(
      (
        await numberGuess.handleGuess({
          guildId: 'g1',
          channelId: 'c2',
          userId: 'u1',
          content: '42',
        })
      ).type,
    ).toBe('none');

    expect(
      await numberGuess.handleGuess({
        guildId: 'g1',
        channelId: 'c1',
        userId: 'u1',
        content: '20',
      }),
    ).toEqual({ type: 'higher' });

    expect(
      await numberGuess.handleGuess({
        guildId: 'g1',
        channelId: 'c1',
        userId: 'u1',
        content: '50',
      }),
    ).toEqual({ type: 'cooldown' });

    expect(
      await numberGuess.handleGuess({
        guildId: 'g1',
        channelId: 'c1',
        userId: 'u2',
        content: '60',
      }),
    ).toEqual({ type: 'lower' });

    advanceMs(3000);
    const won = await numberGuess.handleGuess({
      guildId: 'g1',
      channelId: 'c1',
      userId: 'u1',
      content: '42',
    });
    expect(won).toEqual({
      type: 'won',
      secret: 42,
      attempts: 3,
      elapsedMs: 3000,
      rewardPoints: 10,
      totalVisoPoints: 10,
    });
    expect((await engagement.getProfile('g1', 'u1')).visoPoints).toBe(10);
    expect(numberGuess.getActiveRound('g1')).toBeNull();
    expect(onTimeout).not.toHaveBeenCalled();
  });

  it('expires cleanly when duration elapses without a winner', () => {
    const { numberGuess, advanceMs } = setup(77);
    const onTimeout = vi.fn();

    numberGuess.startRound({
      guildId: 'g1',
      channelId: 'c1',
      min: 1,
      max: 100,
      rewardPoints: 10,
      durationMs: 60_000,
      onTimeout,
    });

    advanceMs(60_000);
    expect(onTimeout).toHaveBeenCalledTimes(1);
    expect(numberGuess.getActiveRound('g1')).toBeNull();
  });
});
