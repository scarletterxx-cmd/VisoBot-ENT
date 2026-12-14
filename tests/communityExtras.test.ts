import { PermissionFlagsBits, type Guild } from 'discord.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { evaluateUserBadges } from '../src/config/badges.js';
import { buildDefaultShopItems, KNOWN_GUILD_DEFAULTS } from '../src/config/shopCatalog.js';
import { createDatabase } from '../src/db/database.js';
import { SqliteRepository } from '../src/db/sqliteRepository.js';
import { EngagementService } from '../src/services/engagementService.js';
import { parseHexColor, ShopService } from '../src/services/shopService.js';
import { matchesStarboardEmoji } from '../src/services/starboardService.js';
import { WeeklyChampionsService } from '../src/services/weeklyChampionsService.js';
import { getZonedWeekContext } from '../src/utils/time.js';

describe('Starboard, Weekly Champions, and Visored Star Custom Roles', () => {
  const cleanups: Array<() => Promise<void> | void> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
  });

  it('matches Unicode and custom emojis for Starboard', () => {
    expect(matchesStarboardEmoji({ id: null, name: '⭐' }, '⭐')).toBe(true);
    expect(matchesStarboardEmoji({ id: null, name: '🔥' }, '⭐')).toBe(false);
    expect(matchesStarboardEmoji({ id: '999', name: 'visostar' }, '<:visostar:999>')).toBe(true);
    expect(matchesStarboardEmoji({ id: '999', name: 'visostar' }, '999')).toBe(true);
    expect(matchesStarboardEmoji({ id: '111', name: 'other' }, '<:visostar:999>')).toBe(false);
  });

  it('tracks weekly messages (with throttle), voice, rep, and event wins per ISO week', async () => {
    let nowMs = Date.UTC(2026, 11, 10, 18, 0, 0); // Thursday 21:00 Istanbul
    const repo = new SqliteRepository(createDatabase(':memory:'));
    cleanups.push(() => repo.close());

    const engagement = new EngagementService(repo, { now: () => nowMs });
    const weekly = new WeeklyChampionsService(repo, engagement, {
      timeZone: 'Europe/Istanbul',
      now: () => nowMs,
    });
    cleanups.push(() => weekly.dispose());

    const weekCtx = getZonedWeekContext(nowMs, 'Europe/Istanbul');
    expect(weekCtx.weekKey).toMatch(/^2026-W\d{2}$/);
    expect(weekCtx.weekday).toBe(4); // Thursday

    expect(await weekly.recordMessage('g1', 'u1')).toBe(true);
    // Throttled within 3s
    nowMs += 1000;
    expect(await weekly.recordMessage('g1', 'u1')).toBe(false);
    // Counts after 3s
    nowMs += 3000;
    expect(await weekly.recordMessage('g1', 'u1')).toBe(true);
    expect(await weekly.recordMessage('g1', 'u2')).toBe(true);

    await weekly.recordVoiceMinute('g1', 'u2', 45);
    await weekly.recordVoiceMinute('g1', 'u1', 15);
    await weekly.recordRep('g1', 'u3');
    await weekly.recordRep('g1', 'u3');
    await weekly.recordEventWin('g1', 'u4');

    const standings = await weekly.getStandings('g1');
    expect(standings.messages[0]?.userId).toBe('u1');
    expect(standings.messages[0]?.messages).toBe(2);
    expect(standings.voiceMinutes[0]?.userId).toBe('u2');
    expect(standings.voiceMinutes[0]?.voiceMinutes).toBe(45);
    expect(standings.repCount[0]?.userId).toBe('u3');
    expect(standings.repCount[0]?.repCount).toBe(2);
    expect(standings.eventWins[0]?.userId).toBe('u4');
    expect(standings.eventWins[0]?.eventWins).toBe(1);

    const u1Stats = await weekly.getUserWeeklyStats('g1', 'u1', standings.weekKey);
    expect(u1Stats).toMatchObject({
      userId: 'u1',
      messages: 2,
      voiceMinutes: 15,
      repCount: 0,
      eventWins: 0,
    });

    const ghostStats = await weekly.getUserWeeklyStats('g1', 'u-none', standings.weekKey);
    expect(ghostStats).toMatchObject({
      userId: 'u-none',
      messages: 0,
      voiceMinutes: 0,
      repCount: 0,
      eventWins: 0,
    });
  });

  it('validates hex colors and restricts custom gradient/icon roles to Visored Star members', async () => {
    expect(parseHexColor('#ff2e93')).toBe('#FF2E93');
    expect(parseHexColor('6c5ce7')).toBe('#6C5CE7');
    expect(parseHexColor('not-a-color')).toBeNull();

    const guildId = KNOWN_GUILD_DEFAULTS.guildId;
    const starRoleId = KNOWN_GUILD_DEFAULTS.visoredStarRoleId;

    const repo = new SqliteRepository(createDatabase(':memory:'));
    cleanups.push(() => repo.close());
    const engagement = new EngagementService(repo);
    const shop = new ShopService(repo, engagement);
    cleanups.push(() => shop.dispose());

    await shop.seedDefaultItems(buildDefaultShopItems(guildId));
    await engagement.awardBonusPoints(guildId, 'u-normal', 500, 'test');
    await engagement.awardBonusPoints(guildId, 'u-star', 500, 'test');

    const createdRoles = new Map<
      string,
      { id: string; name: string; colors: { primaryColor: number; secondaryColor: number | null } }
    >();
    const addRoleSpy = vi.fn().mockResolvedValue(undefined);
    const createRoleSpy = vi
      .fn()
      .mockImplementation(
        (opts: { name: string; colors: { primaryColor: string; secondaryColor?: string } }) => {
          const roleObj = {
            id: 'custom-role-1',
            name: opts.name,
            colors: {
              primaryColor: Number.parseInt(opts.colors.primaryColor.replace('#', ''), 16),
              secondaryColor: opts.colors.secondaryColor
                ? Number.parseInt(opts.colors.secondaryColor.replace('#', ''), 16)
                : null,
            },
            setPosition: vi.fn().mockResolvedValue(undefined),
            delete: vi.fn().mockResolvedValue(undefined),
          };
          createdRoles.set(roleObj.id, roleObj);
          return Promise.resolve(roleObj);
        },
      );

    const mockGuild = {
      id: guildId,
      members: {
        me: {
          permissions: { has: (flag: bigint) => flag === PermissionFlagsBits.ManageRoles },
          roles: { highest: { position: 20 } },
        },
        fetch: vi.fn().mockImplementation((uid: string) =>
          Promise.resolve({
            id: uid,
            roles: {
              cache: {
                has: (rid: string) => uid === 'u-star' && rid === starRoleId,
              },
              add: addRoleSpy,
            },
          }),
        ),
      },
      roles: {
        create: createRoleSpy,
        fetch: vi.fn().mockImplementation((rid: string) => {
          if (rid === starRoleId) return Promise.resolve({ id: starRoleId, position: 10 });
          return Promise.resolve(createdRoles.get(rid) ?? null);
        }),
      },
    } as unknown as Guild;

    // Non-Visored Star member is blocked
    const denied = await shop.createOrExtendCustomRole({
      guild: mockGuild,
      userId: 'u-normal',
      name: 'Normal Rol',
      primaryColor: '#FF2E93',
    });
    expect(denied.ok).toBe(false);
    expect(createRoleSpy).not.toHaveBeenCalled();

    // Visored Star member succeeds with gradient + emoji icon
    const created = await shop.createOrExtendCustomRole({
      guild: mockGuild,
      userId: 'u-star',
      name: 'Gece Yıldızı',
      primaryColor: '#FF2E93',
      secondaryColor: '#6C5CE7',
      unicodeEmoji: '🔥',
    });
    expect(created.ok).toBe(true);
    if (created.ok) {
      expect(created.roleId).toBe('custom-role-1');
      expect(created.newBalance).toBe(250);
    }
    expect(createRoleSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Gece Yıldızı',
        colors: { primaryColor: '#FF2E93', secondaryColor: '#6C5CE7' },
        unicodeEmoji: '🔥',
      }),
    );
    expect(addRoleSpy).toHaveBeenCalledWith('custom-role-1', expect.any(String));
  });

  it('evaluates passive badges and persists rep card color, daily reminders, and room presets', async () => {
    const repo = new SqliteRepository(createDatabase(':memory:'));
    cleanups.push(() => repo.close());
    const engagement = new EngagementService(repo);

    await engagement.adjustTestStats('g1', 'u1', { repDelta: 20, pointsDelta: 600 });
    await engagement.updateRepCard('g1', 'u1', {
      repCardMessage: 'Selam!',
      repCardColorHex: '#FF2E93',
    });
    const prefUpdated = await engagement.updateUserPreferences('g1', 'u1', {
      dailyReminderOptIn: true,
      roomPreset: { channelName: 'VIP Loca', userLimit: 5, moderatorUserIds: ['u2'] },
    });

    expect(prefUpdated.repCardColorHex).toBe('#FF2E93');
    expect(prefUpdated.dailyReminderOptIn).toBe(true);
    expect(prefUpdated.roomPreset).toEqual({
      channelName: 'VIP Loca',
      userLimit: 5,
      moderatorUserIds: ['u2'],
    });

    const badges = evaluateUserBadges({ profile: prefUpdated });
    const unlockedKeys = badges.unlocked.map((b) => b.key);
    expect(unlockedKeys).toContain('rep_1');
    expect(unlockedKeys).toContain('rep_15');
    expect(unlockedKeys).toContain('vp_500');
    expect(unlockedKeys).toContain('rep_artist');
    expect(unlockedKeys).toContain('room_owner');
    expect(unlockedKeys).not.toContain('rep_50');
  });
});
