import { afterEach, describe, expect, it } from 'vitest';
import { ECONOMY_CONFIG } from '../src/config/economy.js';
import { createDatabase } from '../src/db/database.js';
import { SqliteRepository } from '../src/db/sqliteRepository.js';
import { EngagementService } from '../src/services/engagementService.js';
import { formatWelcomeTemplate } from '../src/utils/welcomeUi.js';

const GUILD_ID = 'guild-1';

describe('EngagementService', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
  });

  function setup(startMs = Date.UTC(2026, 0, 1, 10, 0, 0)) {
    let currentTime = startMs;
    const repo = new SqliteRepository(createDatabase(':memory:'));
    cleanups.push(() => repo.close());

    const service = new EngagementService(repo, {
      timeZone: 'Europe/Istanbul',
      now: () => currentTime,
    });

    return {
      service,
      advanceMs: (ms: number) => {
        currentTime += ms;
      },
      setTime: (ms: number) => {
        currentTime = ms;
      },
    };
  }

  it('prevents self-rep, tracks tags, and enforces giver and same-target cooldowns', async () => {
    const { service, advanceMs } = setup();

    const selfResult = await service.giveRep({
      guildId: GUILD_ID,
      fromUserId: 'u1',
      toUserId: 'u1',
      source: 'command',
    });
    expect(selfResult).toEqual({ ok: false, code: 'SELF_REP' });

    const first = await service.giveRep({
      guildId: GUILD_ID,
      fromUserId: 'u1',
      toUserId: 'u2',
      reason: 'Harika yardım',
      tag: 'yardim',
      source: 'command',
    });
    expect(first).toEqual({
      ok: true,
      awardedPoints: ECONOMY_CONFIG.rep.recipientVisoPoints,
      recipientRepCount: 1,
      recipientVisoPoints: ECONOMY_CONFIG.rep.recipientVisoPoints,
      reason: 'Harika yardım',
      tag: 'yardim',
    });
    expect(await service.getRepTagCounts(GUILD_ID, 'u2')).toEqual({ yardim: 1 });

    // Immediate rep to another user is blocked by 2h giver cooldown
    const tooSoon = await service.giveRep({
      guildId: GUILD_ID,
      fromUserId: 'u1',
      toUserId: 'u3',
      source: 'reply',
    });
    expect(tooSoon.ok).toBe(false);
    if (!tooSoon.ok) {
      expect(tooSoon.code).toBe('GIVER_COOLDOWN');
    }

    // After 2h: same target u2 is still blocked by 24h target cooldown
    advanceMs(2 * 60 * 60 * 1000 + 1000);
    const sameTarget = await service.giveRep({
      guildId: GUILD_ID,
      fromUserId: 'u1',
      toUserId: 'u2',
      source: 'command',
    });
    expect(sameTarget.ok).toBe(false);
    if (!sameTarget.ok) {
      expect(sameTarget.code).toBe('TARGET_COOLDOWN');
    }

    // After 2h: different target u3 succeeds
    const differentTarget = await service.giveRep({
      guildId: GUILD_ID,
      fromUserId: 'u1',
      toUserId: 'u3',
      source: 'reply',
    });
    expect(differentTarget.ok).toBe(true);
  });

  it('tracks +5 daily VisoPuan, resets missed days, and awards +15 7-day milestones', async () => {
    const { service, setTime } = setup(Date.UTC(2026, 4, 1, 9, 0, 0));

    const day1 = await service.claimDaily(GUILD_ID, 'u1');
    expect(day1).toMatchObject({
      ok: true,
      basePoints: 5,
      streakBonus: 0,
      milestoneBonus: 0,
      totalAwarded: 5,
      newStreak: 1,
      bestStreak: 1,
    });

    setTime(Date.UTC(2026, 4, 1, 18, 0, 0));
    const sameDay = await service.claimDaily(GUILD_ID, 'u1');
    expect(sameDay.ok).toBe(false);
    if (!sameDay.ok) {
      expect(sameDay.code).toBe('ALREADY_CLAIMED');
    }

    for (let dayOffset = 1; dayOffset <= 6; dayOffset += 1) {
      setTime(Date.UTC(2026, 4, 1 + dayOffset, 9, 0, 0));
      const res = await service.claimDaily(GUILD_ID, 'u1');
      expect(res.ok).toBe(true);
      if (res.ok && dayOffset === 6) {
        expect(res.newStreak).toBe(7);
        expect(res.milestoneBonus).toBe(15);
        expect(res.totalAwarded).toBe(20);
      }
    }

    setTime(Date.UTC(2026, 4, 9, 9, 0, 0));
    const afterMiss = await service.claimDaily(GUILD_ID, 'u1');
    expect(afterMiss).toMatchObject({
      ok: true,
      newStreak: 1,
      bestStreak: 7,
      totalAwarded: 5,
    });
  });

  it('applies customizable per-guild rep settings', async () => {
    const { service, advanceMs } = setup();

    const updated = await service.updateGuildSettings(GUILD_ID, {
      repGiverCooldownMs: 2 * 60 * 60 * 1000,
      repTargetCooldownMs: 4 * 60 * 60 * 1000,
      repRewardPoints: 5,
      replyRepEnabled: false,
      repReactionEmoji: '🔥',
      repLogChannelId: 'chan-log-1',
    });

    expect(updated.repRewardPoints).toBe(5);
    expect(updated.replyRepEnabled).toBe(false);
    expect(updated.repLogChannelId).toBe('chan-log-1');

    const res = await service.giveRep({
      guildId: GUILD_ID,
      fromUserId: 'u1',
      toUserId: 'u2',
      source: 'command',
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.awardedPoints).toBe(5);
    }

    advanceMs(2 * 60 * 60 * 1000 + 1000);
    const after2h = await service.giveRep({
      guildId: GUILD_ID,
      fromUserId: 'u1',
      toUserId: 'u3',
      source: 'command',
    });
    expect(after2h.ok).toBe(true);
  });

  it('orders leaderboards accurately by category', async () => {
    const { service } = setup();

    await service.giveRep({
      guildId: GUILD_ID,
      fromUserId: 'u3',
      toUserId: 'u1',
      source: 'command',
    });
    await service.giveRep({
      guildId: GUILD_ID,
      fromUserId: 'u2',
      toUserId: 'u1',
      source: 'command',
    });
    await service.claimDaily(GUILD_ID, 'u2');

    const repTop = await service.getLeaderboard(GUILD_ID, 'rep');
    expect(repTop[0]?.userId).toBe('u1');
    expect(repTop[0]?.repCount).toBe(2);

    const pointsTop = await service.getLeaderboard(GUILD_ID, 'visopuan');
    expect(pointsTop[0]?.userId).toBe('u1');
    expect(pointsTop[0]?.visoPoints).toBe(6);

    const u2PointsRank = await service.getLeaderboardRank(GUILD_ID, 'u2', 'visopuan');
    expect(u2PointsRank?.rank).toBe(2);
    expect(u2PointsRank?.entry.visoPoints).toBe(5);

    const unknownRank = await service.getLeaderboardRank(GUILD_ID, 'u-ghost', 'rep');
    expect(unknownRank).toBeNull();
  });

  it('saves, updates, and resets custom rep card message and image fields', async () => {
    const { service } = setup();

    const initial = await service.getProfile(GUILD_ID, 'u1');
    expect(initial.repCardMessage).toBeNull();
    expect(initial.repCardImageUrl).toBeNull();

    const updated = await service.updateRepCard(GUILD_ID, 'u1', {
      repCardMessage: '  Sohbete renk katmaya devam!  ',
      repCardImageUrl: 'https://example.com/banner.png',
    });
    expect(updated.repCardMessage).toBe('Sohbete renk katmaya devam!');
    expect(updated.repCardImageUrl).toBe('https://example.com/banner.png');

    const cleared = await service.updateRepCard(GUILD_ID, 'u1', {
      repCardImageUrl: null,
      repCardImageData: null,
    });
    expect(cleared.repCardMessage).toBe('Sohbete renk katmaya devam!');
    expect(cleared.repCardImageUrl).toBeNull();
  });

  it('tracks active voice minutes, awards interval VisoPuan, and sorts voice leaderboard', async () => {
    const { service } = setup();

    const step1 = await service.recordVoiceMinutes({
      guildId: GUILD_ID,
      userId: 'u1',
      minutes: 10,
      intervalMinutes: 15,
      rewardPoints: 2,
    });
    expect(step1).toEqual({
      voiceMinutes: 10,
      voiceProgressMinutes: 10,
      awardedPoints: 0,
      totalVisoPoints: 0,
    });

    const step2 = await service.recordVoiceMinutes({
      guildId: GUILD_ID,
      userId: 'u1',
      minutes: 6,
      intervalMinutes: 15,
      rewardPoints: 2,
    });
    expect(step2).toEqual({
      voiceMinutes: 16,
      voiceProgressMinutes: 1,
      awardedPoints: 2,
      totalVisoPoints: 2,
    });

    await service.recordVoiceMinutes({
      guildId: GUILD_ID,
      userId: 'u2',
      minutes: 25,
      intervalMinutes: 15,
      rewardPoints: 2,
    });

    const voiceTop = await service.getLeaderboard(GUILD_ID, 'ses');
    expect(voiceTop[0]?.userId).toBe('u2');
    expect(voiceTop[0]?.voiceMinutes).toBe(25);
    expect(voiceTop[1]?.userId).toBe('u1');
    expect(voiceTop[1]?.voiceMinutes).toBe(16);
  });

  it('persists welcome & boost guild settings and formats welcome templates', async () => {
    const { service } = setup();

    const updated = await service.updateGuildSettings(GUILD_ID, {
      welcomeChannelId: 'ch-welcome',
      welcomeAutoRoleId: 'role-member',
      welcomeMessage: 'Selam {user}, {server} (#{memberCount})!',
      boostChannelId: 'ch-boost',
      boostRewardPoints: 75,
    });

    expect(updated.welcomeChannelId).toBe('ch-welcome');
    expect(updated.welcomeAutoRoleId).toBe('role-member');
    expect(updated.boostChannelId).toBe('ch-boost');
    expect(updated.boostRewardPoints).toBe(75);

    const formatted = formatWelcomeTemplate(updated.welcomeMessage!, {
      userId: 'u9',
      serverName: 'VisoENT',
      memberCount: 120,
    });
    expect(formatted).toBe('Selam <@u9>, VisoENT (#120)!');
  });
});
