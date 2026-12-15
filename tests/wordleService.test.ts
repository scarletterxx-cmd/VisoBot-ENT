import { describe, expect, it } from 'vitest';
import {
  evaluateWordleGuess,
  formatWordleEmojiRow,
  getDailyWordleSecret,
  isValidTurkishWordleGuess,
  toTurkishUpper,
  WORDLE_WORDS,
} from '../src/config/wordleWords.js';
import { createDatabase } from '../src/db/database.js';
import { SqliteRepository } from '../src/db/sqliteRepository.js';
import { EngagementService } from '../src/services/engagementService.js';
import { WordleService } from '../src/services/wordleService.js';

describe('wordleWords', () => {
  it('curates strictly 5-letter Turkish uppercase words without duplicates', () => {
    expect(WORDLE_WORDS.length).toBeGreaterThanOrEqual(150);
    const seen = new Set<string>();
    for (const word of WORDLE_WORDS) {
      expect(isValidTurkishWordleGuess(word)).toBe(true);
      expect(seen.has(word)).toBe(false);
      seen.add(word);
    }
  });

  it('handles Turkish i/İ and ı/I uppercasing properly', () => {
    expect(toTurkishUpper('çiçek')).toBe('ÇİÇEK');
    expect(toTurkishUpper('ışıkı')).toBe('IŞIKI');
    expect(isValidTurkishWordleGuess(toTurkishUpper('çiçek'))).toBe(true);
    expect(isValidTurkishWordleGuess('ABC')).toBe(false);
    expect(isValidTurkishWordleGuess('ABC12')).toBe(false);
  });

  it('evaluates duplicate letters with exact 2-pass Wordle rules', () => {
    // Secret: KALEM, Guess: LALEK -> L(gray - only 1 L which is green at idx 2), A(green), L(green), E(green), K(yellow)
    const eval1 = evaluateWordleGuess('LALEK', 'KALEM');
    expect(eval1).toEqual(['gray', 'green', 'green', 'green', 'yellow']);
    expect(formatWordleEmojiRow(eval1)).toBe('⬛🟩🟩🟩🟨');

    // Secret: MASAL (2 A's), Guess: ALAMA -> A(yellow), L(yellow), A(yellow), M(yellow), A(gray - 3rd A)
    const eval2 = evaluateWordleGuess('ALAMA', 'MASAL');
    expect(eval2).toEqual(['yellow', 'yellow', 'yellow', 'yellow', 'gray']);

    // Exact match
    expect(evaluateWordleGuess('ÇİÇEK', 'ÇİÇEK')).toEqual([
      'green',
      'green',
      'green',
      'green',
      'green',
    ]);
  });

  it('produces a deterministic daily word per guild and dayKey', () => {
    const w1 = getDailyWordleSecret('guild-1', '2026-06-01');
    const w2 = getDailyWordleSecret('guild-1', '2026-06-01');
    expect(w1).toBe(w2);
    expect(WORDLE_WORDS.includes(w1)).toBe(true);
  });
});

describe('WordleService', () => {
  function setup(nowMs: number) {
    let currentNow = nowMs;
    const repo = new SqliteRepository(createDatabase(':memory:'));
    const engagement = new EngagementService(repo, { now: () => currentNow });
    const wordle = new WordleService(repo, engagement, {
      timeZone: 'Europe/Istanbul',
      now: () => currentNow,
    });
    return {
      repo,
      engagement,
      wordle,
      setNow: (next: number) => {
        currentNow = next;
      },
    };
  }

  it('tracks guesses, rejects duplicates/invalid input, and awards efficiency VP on win', async () => {
    const { repo, engagement, wordle } = setup(Date.UTC(2026, 5, 10, 12, 0, 0));
    const guildId = 'g-wordle';
    const userId = 'u-1';
    const secret = wordle.getSecretWord(guildId);

    // Invalid guess
    const invalid = await wordle.submitGuess({ guildId, userId, rawGuess: 'AB' });
    expect(invalid.ok).toBe(false);

    // Pick a wrong 5-letter Turkish word different from secret
    const wrongWord = WORDLE_WORDS.find((w) => w !== secret)!;
    const first = await wordle.submitGuess({ guildId, userId, rawGuess: wrongWord.toLowerCase() });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.play.status).toBe('playing');
    expect(first.play.attempts).toBe(1);
    expect(first.justFinished).toBe(false);

    // Duplicate guess rejected
    const dup = await wordle.submitGuess({ guildId, userId, rawGuess: wrongWord });
    expect(dup.ok).toBe(false);

    // Correct guess on attempt 2 -> base 10 + efficiency bonus 6 = 16 VP
    const win = await wordle.submitGuess({ guildId, userId, rawGuess: secret });
    expect(win.ok).toBe(true);
    if (!win.ok) return;
    expect(win.play.status).toBe('won');
    expect(win.play.attempts).toBe(2);
    expect(win.play.rewardPoints).toBe(16);
    expect(win.justFinished).toBe(true);
    expect(win.newBalance).toBe(16);

    const profile = await engagement.getProfile(guildId, userId);
    expect(profile.visoPoints).toBe(16);

    // Further guesses blocked after win
    const afterWin = await wordle.submitGuess({ guildId, userId, rawGuess: 'KALEM' });
    expect(afterWin.ok).toBe(false);

    // Share allowed only once
    const share1 = await wordle.markShared(guildId, userId);
    expect(share1.ok).toBe(true);
    const share2 = await wordle.markShared(guildId, userId);
    expect(share2.ok).toBe(false);

    wordle.dispose();
    await repo.close();
  });

  it('marks play as lost after 6 wrong guesses and ranks winners by fewest attempts', async () => {
    const { repo, wordle, setNow } = setup(Date.UTC(2026, 5, 11, 10, 0, 0));
    const guildId = 'g-rank';
    const secret = wordle.getSecretWord(guildId);
    const wrongs = WORDLE_WORDS.filter((w) => w !== secret).slice(0, 6);

    // u-loser uses 6 wrong guesses
    for (const w of wrongs) {
      const res = await wordle.submitGuess({ guildId, userId: 'u-loser', rawGuess: w });
      expect(res.ok).toBe(true);
    }
    const loserPlay = await wordle.getOrCreatePlay(guildId, 'u-loser');
    expect(loserPlay.status).toBe('lost');
    expect(loserPlay.rewardPoints).toBe(0);

    // u-slow solves in 3 attempts
    await wordle.submitGuess({ guildId, userId: 'u-slow', rawGuess: wrongs[0]! });
    await wordle.submitGuess({ guildId, userId: 'u-slow', rawGuess: wrongs[1]! });
    await wordle.submitGuess({ guildId, userId: 'u-slow', rawGuess: secret });

    // u-fast solves in 1 attempt
    setNow(Date.UTC(2026, 5, 11, 10, 5, 0));
    await wordle.submitGuess({ guildId, userId: 'u-fast', rawGuess: secret });

    const board = await wordle.getDayLeaderboard(guildId);
    expect(board.totalPlayers).toBe(3);
    expect(board.finishedCount).toBe(3);
    expect(board.winners.length).toBe(2);
    expect(board.winners.map((w) => w.userId)).toEqual(['u-fast', 'u-slow']);

    wordle.dispose();
    await repo.close();
  });

  it('computes consecutive daily win streaks in getUserStats', async () => {
    const { repo, wordle, setNow } = setup(Date.UTC(2026, 5, 12, 12, 0, 0));
    const guildId = 'g-streak';
    const userId = 'u-streak';

    // Day 1 win
    await wordle.submitGuess({
      guildId,
      userId,
      rawGuess: wordle.getSecretWord(guildId),
    });

    // Day 2 win
    setNow(Date.UTC(2026, 5, 13, 12, 0, 0));
    await wordle.submitGuess({
      guildId,
      userId,
      rawGuess: wordle.getSecretWord(guildId),
    });

    const stats = await wordle.getUserStats(guildId, userId);
    expect(stats.played).toBe(2);
    expect(stats.won).toBe(2);
    expect(stats.currentStreak).toBe(2);
    expect(stats.bestAttempts).toBe(1);
    expect(stats.totalPointsEarned).toBe(32);

    wordle.dispose();
    await repo.close();
  });
});
