import { afterEach, describe, expect, it, vi } from 'vitest';
import { SCRAMBLE_WORDS, TRIVIA_QUESTIONS } from '../src/config/eventBank.js';
import { createDatabase } from '../src/db/database.js';
import { SqliteRepository } from '../src/db/sqliteRepository.js';
import { EngagementService } from '../src/services/engagementService.js';
import { QuickEventService } from '../src/services/quickEventService.js';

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
    expect(win).toEqual({
      type: 'won',
      eventType: 'kelime',
      answerDisplay: targetWord,
      attempts: 2,
      rewardPoints: 8,
      totalVisoPoints: 8,
    });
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
    expect(won).toEqual({
      type: 'won',
      eventType: 'matematik',
      answerDisplay: String(answer),
      attempts: 1,
      rewardPoints: 10,
      totalVisoPoints: 10,
    });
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
    const wrongIdx = (question.correctIndex + 1) % 4;

    const wrong = await service.handleTriviaClick({
      guildId: GUILD_ID,
      channelId: CHANNEL_ID,
      roundId: started.round.id,
      userId: 'u1',
      choiceIndex: wrongIdx,
    });
    expect(wrong).toEqual({ type: 'wrong' });

    const secondTry = await service.handleTriviaClick({
      guildId: GUILD_ID,
      channelId: CHANNEL_ID,
      roundId: started.round.id,
      userId: 'u1',
      choiceIndex: question.correctIndex,
    });
    expect(secondTry).toEqual({ type: 'already_tried' });

    const win = await service.handleTriviaClick({
      guildId: GUILD_ID,
      channelId: CHANNEL_ID,
      roundId: started.round.id,
      userId: 'u2',
      choiceIndex: question.correctIndex,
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
});
