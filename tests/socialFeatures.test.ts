import { afterEach, describe, expect, it } from 'vitest';
import { createDatabase } from '../src/db/database.js';
import { SqliteRepository } from '../src/db/sqliteRepository.js';
import { BlindBuddyService } from '../src/services/blindBuddyService.js';
import { EngagementService } from '../src/services/engagementService.js';
import { VibeCheckService } from '../src/services/vibeCheckService.js';

const GUILD_ID = 'guild-social-1';

describe('BlindBuddyService & VibeCheckService', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
  });

  function setup(nowMs = Date.UTC(2026, 5, 10, 18, 30, 0)) {
    const repo = new SqliteRepository(createDatabase(':memory:'));
    const engagement = new EngagementService(repo, {
      timeZone: 'Europe/Istanbul',
      now: () => nowMs,
    });
    const blindBuddy = new BlindBuddyService(repo, engagement, {
      timeZone: 'Europe/Istanbul',
      now: () => nowMs,
      random: () => 0.25,
    });
    const vibeCheck = new VibeCheckService(repo, engagement, {
      timeZone: 'Europe/Istanbul',
      now: () => nowMs,
    });

    cleanups.push(async () => {
      blindBuddy.dispose();
      vibeCheck.dispose();
      await repo.close();
    });

    return { engagement, blindBuddy, vibeCheck };
  }

  it('pairs odd/even signups into groups, rewards +40 VP on mutual confirmation, and auto-pairs latecomers', async () => {
    const { engagement, blindBuddy } = setup();

    // 3 users join -> should form a trio so nobody is left out
    expect((await blindBuddy.toggleSignup(GUILD_ID, 'u1')).status).toBe('joined');
    expect((await blindBuddy.toggleSignup(GUILD_ID, 'u2')).status).toBe('joined');
    expect((await blindBuddy.toggleSignup(GUILD_ID, 'u3')).status).toBe('joined');

    const paired = await blindBuddy.runPairing(GUILD_ID);
    expect(paired.ok).toBe(true);
    if (!paired.ok) return;
    expect(paired.createdPairs).toHaveLength(1);
    expect(paired.createdPairs[0]?.memberIds).toHaveLength(3);

    // Mutual confirmation awards +40 VP only once all 3 confirm
    const c1 = await blindBuddy.confirmMission(GUILD_ID, 'u1');
    expect(c1.ok && !c1.completed).toBe(true);
    const c2 = await blindBuddy.confirmMission(GUILD_ID, 'u2');
    expect(c2.ok && !c2.completed).toBe(true);
    const c3 = await blindBuddy.confirmMission(GUILD_ID, 'u3');
    expect(c3.ok && c3.completed && c3.rewardPoints === 40).toBe(true);

    expect((await engagement.getProfile(GUILD_ID, 'u1')).visoPoints).toBe(40);
    expect((await engagement.getProfile(GUILD_ID, 'u2')).visoPoints).toBe(40);
    expect((await engagement.getProfile(GUILD_ID, 'u3')).visoPoints).toBe(40);

    // Latecomers after weekly pairing auto-pair as soon as 2 join
    const late1 = await blindBuddy.toggleSignup(GUILD_ID, 'u4');
    expect(late1.status === 'joined' && !late1.autoPaired).toBe(true);
    const late2 = await blindBuddy.toggleSignup(GUILD_ID, 'u5');
    expect(late2.status === 'joined' && Boolean(late2.autoPaired)).toBe(true);
  });

  it('tracks live Vibe Check percentages and awards +3 VP strictly once per day even if mood changes', async () => {
    const { engagement, vibeCheck } = setup();

    const v1 = await vibeCheck.castVote({ guildId: GUILD_ID, userId: 'u1', mood: 'gaming' });
    expect(v1.awardedPoints).toBe(3);
    expect(v1.summary.dominant?.meta.key).toBe('gaming');
    expect(v1.summary.dominant?.percent).toBe(100);

    const v2 = await vibeCheck.castVote({ guildId: GUILD_ID, userId: 'u2', mood: 'gaming' });
    expect(v2.awardedPoints).toBe(3);

    const v3 = await vibeCheck.castVote({ guildId: GUILD_ID, userId: 'u3', mood: 'tired' });
    expect(v3.awardedPoints).toBe(3);
    expect(v3.summary.totalVotes).toBe(3);
    expect(v3.summary.percents.gaming).toBe(67);
    expect(v3.summary.percents.tired).toBe(33);

    // u1 changes mood -> no duplicate reward
    const v1Change = await vibeCheck.castVote({
      guildId: GUILD_ID,
      userId: 'u1',
      mood: 'energetic',
    });
    expect(v1Change.awardedPoints).toBe(0);
    expect(v1Change.changedMood).toBe(true);
    expect((await engagement.getProfile(GUILD_ID, 'u1')).visoPoints).toBe(3);
  });
});
