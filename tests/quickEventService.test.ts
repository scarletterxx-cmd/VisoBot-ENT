import { afterEach, describe, expect, it, vi } from 'vitest';
import { SCRAMBLE_WORDS, TRIVIA_QUESTIONS } from '../src/config/eventBank.js';
import { createDatabase } from '../src/db/database.js';
import { SqliteRepository } from '../src/db/sqliteRepository.js';
import { EngagementService } from '../src/services/engagementService.js';
import { QuickEventService } from '../src/services/quickEventService.js';
import type { VisoClient } from '../src/client/VisoClient.js';
import {
  isWithinQuietHours,
  recordUnansweredEventAndMaybeCleanup,
  resetUnansweredEventStreak,
} from '../src/utils/numberGuessDispatcher.js';

const GUILD_ID = 'guild-events';
const CHANNEL_ID = 'ch-events';

describe('QuickEventService', () => {
  const cleanups: Array<() => Promise<void> | void> = [];

  afterEach(async () => {
    vi.useRealTimers();
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
  });

  function setup(fixedPick = 0) {
    const repo = new SqliteRepository(createDatabase(':memory:'));
    cleanups.push(() => repo.close());
    const engagement = new EngagementService(repo);
    const service = new QuickEventService(engagement, {
      randomPick: (min) => Math.max(min, fixedPick),
    });
    cleanups.push(() => service.dispose());
    return { service, engagement };
  }

  it('runs a Word Scramble round and accepts case-insensitive Turkish answers', async () => {
    const { service } = setup(0);
    const onTimeout = vi.fn();

    const started = service.startRound({
      guildId: GUILD_ID,
      channelId: CHANNEL_ID,
      type: 'kelime',
      rewardPoints: 8,
      onTimeout,
    });
    expect(started.ok).toBe(true);
    if (!started.ok || started.round.type !== 'kelime') return;

    const targetWord = SCRAMBLE_WORDS[0]!.word;
    expect(started.round.word).toBe(targetWord);
    expect(started.round.scrambled).not.toBe(targetWord.toLocaleUpperCase('tr-TR'));

    const wrong = await service.handleChatAnswer({
      guildId: GUILD_ID,
      channelId: CHANNEL_ID,
      userId: 'u1',
      content: 'yanlis',
    });
    expect(wrong).toEqual({ type: 'none' });

    const win = await service.handleChatAnswer({
      guildId: GUILD_ID,
      channelId: CHANNEL_ID,
      userId: 'u2',
      content: `  ${targetWord.toLocaleLowerCase('tr-TR')}  `,
    });
    expect(win).toMatchObject({
      type: 'won',
      eventType: 'kelime',
      answerDisplay: targetWord,
      attempts: 2,
      rewardPoints: 8,
      totalVisoPoints: 8,
    });
    if (win.type === 'won') expect(win.elapsedMs).toBeGreaterThanOrEqual(0);
  });

  it('runs a Quick Math round and awards VisoPuan to the first solver', async () => {
    const { service } = setup(0);
    const started = service.startRound({
      guildId: GUILD_ID,
      channelId: CHANNEL_ID,
      type: 'matematik',
      rewardPoints: 10,
      onTimeout: vi.fn(),
    });
    expect(started.ok).toBe(true);
    if (!started.ok || started.round.type !== 'matematik') return;

    const answer = started.round.answer;
    const won = await service.handleChatAnswer({
      guildId: GUILD_ID,
      channelId: CHANNEL_ID,
      userId: 'u1',
      content: String(answer),
    });
    expect(won).toMatchObject({
      type: 'won',
      eventType: 'matematik',
      answerDisplay: String(answer),
      attempts: 1,
      rewardPoints: 10,
      totalVisoPoints: 10,
    });
    if (won.type === 'won') expect(won.elapsedMs).toBeGreaterThanOrEqual(0);
  });

  it('enforces one attempt per user in Button Trivia and closes on win or timeout', async () => {
    vi.useFakeTimers();
    const { service } = setup(0);
    const onTimeout = vi.fn();

    const started = service.startRound({
      guildId: GUILD_ID,
      channelId: CHANNEL_ID,
      type: 'bilgi',
      rewardPoints: 12,
      durationMs: 30_000,
      onTimeout,
    });
    expect(started.ok).toBe(true);
    if (!started.ok || started.round.type !== 'bilgi') return;

    const question = TRIVIA_QUESTIONS[0]!;
    const correctIdx = started.round.correctIndex;
    const wrongIdx = (correctIdx + 1) % 4;

    const wrong = await service.handleTriviaClick({
      guildId: GUILD_ID,
      channelId: CHANNEL_ID,
      roundId: started.round.id,
      userId: 'u1',
      choiceIndex: wrongIdx,
    });
    expect(wrong.type).toBe('wrong');
    if (wrong.type === 'wrong') {
      expect(wrong.round.attempts).toBe(1);
    }

    const secondTry = await service.handleTriviaClick({
      guildId: GUILD_ID,
      channelId: CHANNEL_ID,
      roundId: started.round.id,
      userId: 'u1',
      choiceIndex: correctIdx,
    });
    expect(secondTry).toEqual({ type: 'already_tried' });

    const win = await service.handleTriviaClick({
      guildId: GUILD_ID,
      channelId: CHANNEL_ID,
      roundId: started.round.id,
      userId: 'u2',
      choiceIndex: correctIdx,
    });
    expect(win.type).toBe('won');
    if (win.type === 'won') {
      expect(win.answerDisplay).toBe(question.options[question.correctIndex]);
      expect(win.totalVisoPoints).toBe(12);
    }
    expect(service.getActiveRound(GUILD_ID)).toBeNull();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(onTimeout).not.toHaveBeenCalled();
  });

  it('has expanded question/word banks, accepts ASCII-typed Turkish words, triggers halfway hints, and supports cancelRound', async () => {
    vi.useFakeTimers();
    expect(TRIVIA_QUESTIONS.length).toBeGreaterThanOrEqual(140);
    expect(SCRAMBLE_WORDS.length).toBeGreaterThanOrEqual(150);

    const { service } = setup(0);
    const onHint = vi.fn();
    const onTimeout = vi.fn();

    const started = service.startRound({
      guildId: GUILD_ID,
      channelId: CHANNEL_ID,
      type: 'kelime',
      durationMs: 40_000,
      onHint,
      onTimeout,
    });
    expect(started.ok).toBe(true);
    if (!started.ok || started.round.type !== 'kelime') return;
    expect(started.round.word).toBe('Gökyüzü');

    await vi.advanceTimersByTimeAsync(20_000);
    expect(onHint).toHaveBeenCalledTimes(1);

    // ASCII-typed Turkish without diacritics ("gokyuzu") must be accepted
    const win = await service.handleChatAnswer({
      guildId: GUILD_ID,
      channelId: CHANNEL_ID,
      userId: 'u1',
      content: 'gokyuzu',
    });
    expect(win.type).toBe('won');

    // cancelRound cleanly stops an active round
    const r2 = service.startRound({
      guildId: GUILD_ID,
      channelId: CHANNEL_ID,
      type: 'matematik',
      durationMs: 30_000,
      onTimeout,
    });
    expect(r2.ok).toBe(true);
    expect(service.cancelRound(GUILD_ID)).not.toBeNull();
    expect(service.getActiveRound(GUILD_ID)).toBeNull();
  });

  it('awards event win-streak combo bonuses and evaluates quiet hours accurately', async () => {
    const { service } = setup(0);

    const w1 = await service.recordEventWinStreak(GUILD_ID, 'u1');
    expect(w1).toEqual({ streak: 1, comboBonus: 0 });

    const w2 = await service.recordEventWinStreak(GUILD_ID, 'u1');
    expect(w2).toMatchObject({ streak: 2, comboBonus: 3, totalVisoPoints: 3 });

    const w3 = await service.recordEventWinStreak(GUILD_ID, 'u1');
    expect(w3).toMatchObject({ streak: 3, comboBonus: 3, totalVisoPoints: 6 });

    const w4 = await service.recordEventWinStreak(GUILD_ID, 'u1');
    expect(w4).toMatchObject({ streak: 4, comboBonus: 5, totalVisoPoints: 11 });

    // Different winner resets streak
    const other = await service.recordEventWinStreak(GUILD_ID, 'u2');
    expect(other).toEqual({ streak: 1, comboBonus: 0 });

    // Quiet hours: 00:00-08:00
    expect(isWithinQuietHours(0, 0, 8)).toBe(true);
    expect(isWithinQuietHours(7, 0, 8)).toBe(true);
    expect(isWithinQuietHours(8, 0, 8)).toBe(false);
    expect(isWithinQuietHours(23, 0, 8)).toBe(false);

    // Wrap-around quiet hours: 23:00-07:00
    expect(isWithinQuietHours(23, 23, 7)).toBe(true);
    expect(isWithinQuietHours(3, 23, 7)).toBe(true);
    expect(isWithinQuietHours(7, 23, 7)).toBe(false);
  });

  it('deletes tracked event messages after 3 consecutive unanswered rounds and resets on win', async () => {
    const deleteMock = vi.fn(() => Promise.resolve());
    const mockClient = {
      channels: {
        fetch: vi.fn(() =>
          Promise.resolve({
            isTextBased: () => true,
            messages: { delete: deleteMock },
          }),
        ),
      },
    } as unknown as VisoClient;

    resetUnansweredEventStreak(GUILD_ID, CHANNEL_ID);

    const r1 = await recordUnansweredEventAndMaybeCleanup(mockClient, GUILD_ID, CHANNEL_ID, [
      'm1',
      'm2',
    ]);
    expect(r1).toEqual({ cleaned: false, deletedCount: 0 });
    expect(deleteMock).not.toHaveBeenCalled();

    const r2 = await recordUnansweredEventAndMaybeCleanup(mockClient, GUILD_ID, CHANNEL_ID, [
      'm3',
      'm4',
    ]);
    expect(r2).toEqual({ cleaned: false, deletedCount: 0 });
    expect(deleteMock).not.toHaveBeenCalled();

    // Reset simulates someone winning before the 3rd timeout
    resetUnansweredEventStreak(GUILD_ID, CHANNEL_ID);

    const afterReset1 = await recordUnansweredEventAndMaybeCleanup(
      mockClient,
      GUILD_ID,
      CHANNEL_ID,
      ['a1'],
    );
    const afterReset2 = await recordUnansweredEventAndMaybeCleanup(
      mockClient,
      GUILD_ID,
      CHANNEL_ID,
      ['a2', 'a3'],
    );
    expect(afterReset1.cleaned).toBe(false);
    expect(afterReset2.cleaned).toBe(false);
    expect(deleteMock).not.toHaveBeenCalled();

    // 3rd consecutive unanswered event deletes all messages from those 3 events
    const afterReset3 = await recordUnansweredEventAndMaybeCleanup(
      mockClient,
      GUILD_ID,
      CHANNEL_ID,
      ['a4', 'a5'],
    );
    expect(afterReset3).toEqual({ cleaned: true, deletedCount: 5 });
    expect(deleteMock).toHaveBeenCalledTimes(5);
    expect(deleteMock.mock.calls.map((c) => c[0])).toEqual(['a1', 'a2', 'a3', 'a4', 'a5']);
  });
});
