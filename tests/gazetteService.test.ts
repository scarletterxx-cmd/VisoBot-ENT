import type { Client } from 'discord.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDatabase } from '../src/db/database.js';
import { SqliteRepository } from '../src/db/sqliteRepository.js';
import { EngagementService } from '../src/services/engagementService.js';
import { GazetteService } from '../src/services/gazetteService.js';
import { formatWeekRangeTr, getPreviousWeekKey, getWeekCalendarDays } from '../src/utils/time.js';

const GUILD_ID = 'guild-gazette-1';

describe('GazetteService (Haftalık VisoGazete)', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
  });

  function setup(initialMs = Date.UTC(2026, 5, 10, 12, 0, 0)) {
    let nowMs = initialMs;
    const repo = new SqliteRepository(createDatabase(':memory:'));
    const engagement = new EngagementService(repo, {
      timeZone: 'Europe/Istanbul',
      now: () => nowMs,
    });
    const gazette = new GazetteService(repo, engagement, {
      timeZone: 'Europe/Istanbul',
      now: () => nowMs,
    });

    cleanups.push(async () => {
      gazette.dispose();
      await repo.close();
    });

    return {
      repo,
      engagement,
      gazette,
      setNow: (ms: number) => {
        nowMs = ms;
      },
      advanceMs: (ms: number) => {
        nowMs += ms;
      },
    };
  }

  it('tracks all 7 magazine columns accurately and builds personal reports', async () => {
    // 03:30 Europe/Istanbul (UTC+3 -> 00:30 UTC) for night owl tracking
    const { gazette, setNow, advanceMs } = setup(Date.UTC(2026, 5, 10, 0, 30, 0));

    // Night owl: owl1 sends 4 night messages & 10 night voice minutes
    for (let i = 0; i < 4; i += 1) {
      await gazette.recordMessage({ guildId: GUILD_ID, userId: 'owl1', contentLength: 20 });
    }
    for (let i = 0; i < 10; i += 1) {
      advanceMs(60_000);
      await gazette.recordVoiceMinute(GUILD_ID, 'owl1', 1);
    }

    // Switch to daytime (15:00 Europe/Istanbul -> 12:00 UTC)
    setNow(Date.UTC(2026, 5, 10, 12, 0, 0));

    // Voice marathon: voice1 stays 45 uninterrupted minutes
    for (let i = 0; i < 45; i += 1) {
      advanceMs(60_000);
      await gazette.recordVoiceMinute(GUILD_ID, 'voice1', 1);
    }

    // Best duo: duoA & duoB reply to each other + give rep
    await gazette.recordMessage({
      guildId: GUILD_ID,
      userId: 'duoA',
      contentLength: 30,
      replyToUserId: 'duoB',
    });
    await gazette.recordMessage({
      guildId: GUILD_ID,
      userId: 'duoB',
      contentLength: 30,
      replyToUserId: 'duoA',
    });
    await gazette.recordRep(GUILD_ID, 'duoA', 'duoB');

    // Silent killer: ghost1 sends only 2 messages but hits Starboard twice + gets 2 reps
    await gazette.recordMessage({ guildId: GUILD_ID, userId: 'ghost1', contentLength: 15 });
    await gazette.recordMessage({ guildId: GUILD_ID, userId: 'ghost1', contentLength: 15 });
    await gazette.recordStarboard(GUILD_ID, 'ghost1');
    await gazette.recordStarboard(GUILD_ID, 'ghost1');
    await gazette.recordRep(GUILD_ID, 'owl1', 'ghost1');
    await gazette.recordRep(GUILD_ID, 'voice1', 'ghost1');

    // Chatterbox: essay1 sends 15 long messages (200 chars each)
    for (let i = 0; i < 15; i += 1) {
      await gazette.recordMessage({ guildId: GUILD_ID, userId: 'essay1', contentLength: 200 });
    }

    // Emoji king: energy1 gives 8 reactions
    for (let i = 0; i < 8; i += 1) {
      await gazette.recordReaction(GUILD_ID, 'energy1');
    }

    const edition = await gazette.buildEdition(GUILD_ID);
    const byCat = new Map(edition.awards.map((a) => [a.category, a]));

    expect(byCat.get('night_owl')?.primaryUserId).toBe('owl1');
    expect(byCat.get('voice_marathon')?.primaryUserId).toBe('voice1');
    expect(
      [byCat.get('best_duo')?.primaryUserId, byCat.get('best_duo')?.secondaryUserId].sort(),
    ).toEqual(['duoA', 'duoB']);
    expect(byCat.get('silent_killer')?.primaryUserId).toBe('ghost1');
    expect(byCat.get('chatterbox')?.primaryUserId).toBe('essay1');
    expect(byCat.get('star_magnet')?.primaryUserId).toBe('ghost1');
    expect(byCat.get('emoji_king')?.primaryUserId).toBe('energy1');

    const report = await gazette.getPersonalReport(GUILD_ID, 'duoA');
    expect(report.topBuddy?.userId).toBe('duoB');
    expect(report.leadingCategories.some((c) => c.category === 'best_duo')).toBe(true);
  });

  it('supports deep customization (identity, tone, category toggle/overrides, custom stories) and publishes with rewards', async () => {
    const { engagement, gazette } = setup(Date.UTC(2026, 5, 10, 0, 30, 0));

    await gazette.updateConfig(GUILD_ID, {
      channelId: 'ch-gazete',
      paperName: 'ENT Magazin',
      subtitle: 'Haftalık Dedikodu Dosyası',
      accentColorHex: '#EC4899',
      tone: 'kaos',
      rewardPoints: 20,
    });

    await gazette.setCategoryOverride(GUILD_ID, 'night_owl', {
      emoji: '🦇',
      title: 'Gece Vampirleri',
      template: 'Vampir {user} sabaha kadar uyumadı: {value}',
    });

    // Disable star_magnet
    const toggled = await gazette.toggleCategory(GUILD_ID, 'star_magnet');
    expect(toggled.enabled).toBe(false);

    // Add custom editorial story
    const storyRes = await gazette.addCustomStory(GUILD_ID, {
      title: 'Bomba Duyuru',
      body: 'Haftaya sürpriz etkinlik geliyor!',
      authorId: 'admin1',
    });
    expect(storyRes.ok).toBe(true);

    await gazette.recordMessage({ guildId: GUILD_ID, userId: 'owl1', contentLength: 25 });
    await gazette.recordStarboard(GUILD_ID, 'owl1');

    const edition = await gazette.buildEdition(GUILD_ID);
    expect(edition.config.paperName).toBe('ENT Magazin');
    expect(edition.awards.some((a) => a.category === 'star_magnet')).toBe(false);
    const nightAward = edition.awards.find((a) => a.category === 'night_owl');
    expect(nightAward?.emoji).toBe('🦇');
    expect(nightAward?.title).toBe('Gece Vampirleri');
    expect(nightAward?.headline).toContain('<@owl1>');
    expect(edition.customStories).toHaveLength(1);

    const sendMock = vi.fn(() => Promise.resolve({ id: 'msg-1' }));
    const mockClient = {
      channels: {
        fetch: vi.fn(() =>
          Promise.resolve({
            id: 'ch-gazete',
            isTextBased: () => true,
            send: sendMock,
          }),
        ),
      },
    } as unknown as Client;

    const pub = await gazette.publishEdition(mockClient, GUILD_ID, {
      distributeRewards: true,
      clearStoriesAfter: true,
    });
    expect(pub.ok).toBe(true);
    expect(pub.issueNumber).toBe(1);
    expect(sendMock).toHaveBeenCalledTimes(1);

    const profile = await engagement.getProfile(GUILD_ID, 'owl1');
    expect(profile.visoPoints).toBe(20);

    const updatedCfg = await gazette.getConfig(GUILD_ID);
    expect(updatedCfg.issueNumber).toBe(1);
    expect(updatedCfg.customStories).toHaveLength(0);

    const archive = await gazette.getArchiveList(GUILD_ID);
    expect(archive).toHaveLength(1);
    expect(archive[0]?.issueNumber).toBe(1);
    expect(archive[0]?.paperName).toBe('ENT Magazin');
  });

  it('computes v2 Cover MVP, runner-ups, Wordle/Event columns, week-over-week delta, and dominant vibe', async () => {
    const { repo, gazette } = setup(Date.UTC(2026, 5, 10, 12, 0, 0));
    const weekKey = gazette.getCurrentWeekKey();
    const prevWeekKey = getPreviousWeekKey(weekKey)!;
    const weekDays = getWeekCalendarDays(weekKey);

    expect(formatWeekRangeTr('2026-W51')).toBe('14–20 Aralık 2026');
    expect(weekDays).toHaveLength(7);

    // Seed previous week messages (10 messages) vs current week (15 messages -> +50%)
    await repo.incrementGazetteMetrics({
      guildId: GUILD_ID,
      weekKey: prevWeekKey,
      userId: 'prev-user',
      messagesDelta: 10,
      timestamp: Date.UTC(2026, 5, 3, 12, 0, 0),
    });

    for (let i = 0; i < 10; i += 1) {
      await gazette.recordMessage({ guildId: GUILD_ID, userId: 'champ', contentLength: 40 });
    }
    for (let i = 0; i < 5; i += 1) {
      await gazette.recordMessage({ guildId: GUILD_ID, userId: 'runner', contentLength: 20 });
    }

    // Event hunter: champ 4 wins, runner 2 wins
    await repo.incrementWeeklyStat({
      guildId: GUILD_ID,
      weekKey,
      userId: 'champ',
      field: 'eventWins',
      delta: 4,
      timestamp: Date.UTC(2026, 5, 10, 12, 0, 0),
    });
    await repo.incrementWeeklyStat({
      guildId: GUILD_ID,
      weekKey,
      userId: 'runner',
      field: 'eventWins',
      delta: 2,
      timestamp: Date.UTC(2026, 5, 10, 12, 0, 0),
    });

    // Wordle master: champ solves 2 days (avg 2.5), runner solves 1 day (3)
    await repo.upsertWordlePlay({
      guildId: GUILD_ID,
      dayKey: weekDays[0]!,
      userId: 'champ',
      guesses: ['KALEM', 'ÇİÇEK'],
      status: 'won',
      attempts: 2,
      rewardPoints: 16,
      shared: false,
      startedAt: 1,
      finishedAt: 2,
      updatedAt: 2,
    });
    await repo.upsertWordlePlay({
      guildId: GUILD_ID,
      dayKey: weekDays[1]!,
      userId: 'champ',
      guesses: ['KALEM', 'MASAL', 'ÇİÇEK'],
      status: 'won',
      attempts: 3,
      rewardPoints: 14,
      shared: false,
      startedAt: 1,
      finishedAt: 2,
      updatedAt: 2,
    });
    await repo.upsertWordlePlay({
      guildId: GUILD_ID,
      dayKey: weekDays[0]!,
      userId: 'runner',
      guesses: ['KALEM', 'MASAL', 'ÇİÇEK'],
      status: 'won',
      attempts: 3,
      rewardPoints: 14,
      shared: false,
      startedAt: 1,
      finishedAt: 2,
      updatedAt: 2,
    });

    // Weekly Vibe votes: 2 gaming, 1 energetic -> gaming %67
    await repo.upsertVibeCheckDay({
      guildId: GUILD_ID,
      dayKey: weekDays[0]!,
      channelId: 'ch-vibe',
      messageId: 'm-1',
      votes: { u1: 'gaming', u2: 'gaming', u3: 'energetic' },
      rewardedUserIds: ['u1', 'u2', 'u3'],
      updatedAt: 1,
    });

    const edition = await gazette.buildEdition(GUILD_ID, weekKey);
    const byCat = new Map(edition.awards.map((a) => [a.category, a]));

    expect(byCat.get('wordle_master')?.primaryUserId).toBe('champ');
    expect(byCat.get('wordle_master')?.runnerUp?.primaryUserId).toBe('runner');
    expect(byCat.get('event_hunter')?.primaryUserId).toBe('champ');
    expect(byCat.get('event_hunter')?.runnerUp?.primaryUserId).toBe('runner');

    expect(edition.mvp?.userId).toBe('champ');
    expect(edition.mvp?.awardCount).toBeGreaterThanOrEqual(2);
    expect(edition.summary.messagesDeltaPct).toBe(50);
    expect(edition.summary.dominantVibeText).toContain('Oyun Havasında');
    expect(edition.summary.totalWordleWins).toBe(3);
    expect(edition.summary.totalEventWins).toBe(6);
  });
});
