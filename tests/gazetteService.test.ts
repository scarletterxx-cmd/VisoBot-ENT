import type { Client } from 'discord.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDatabase } from '../src/db/database.js';
import { SqliteRepository } from '../src/db/sqliteRepository.js';
import { EngagementService } from '../src/services/engagementService.js';
import { GazetteService } from '../src/services/gazetteService.js';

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
});
