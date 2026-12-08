import { ChannelType, PermissionFlagsBits, type Guild } from 'discord.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDatabase } from '../src/db/database.js';
import { SqliteRepository } from '../src/db/sqliteRepository.js';
import { EngagementService } from '../src/services/engagementService.js';
import { PrivateRoomService } from '../src/services/privateRoomService.js';

const GUILD_ID = 'guild-1';
const BOT_ID = 'bot-1';
const CATEGORY_ID = 'cat-1';

function createMockGuild() {
  let channelSeq = 100;
  const voiceChannels = new Map<
    string,
    {
      id: string;
      type: ChannelType.GuildVoice;
      name: string;
      userLimit: number;
      client: { user: { id: string } };
      permissionsFor: () => { has: () => boolean };
      setName: ReturnType<typeof vi.fn>;
      setUserLimit: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
      permissionOverwrites: { set: ReturnType<typeof vi.fn> };
    }
  >();

  const categoryChannel = {
    id: CATEGORY_ID,
    type: ChannelType.GuildCategory,
    permissionsFor: () => ({ has: () => true }),
  };

  const membersMap = new Map<
    string,
    {
      id: string;
      user: { bot: boolean };
      voice: {
        channelId: string | null;
        setChannel: ReturnType<typeof vi.fn>;
        disconnect: ReturnType<typeof vi.fn>;
      };
    }
  >();

  const ensureMockMember = (userId: string, isBot = false) => {
    let m = membersMap.get(userId);
    if (!m) {
      m = {
        id: userId,
        user: { bot: isBot },
        voice: {
          channelId: null,
          setChannel: vi.fn(() => Promise.resolve()),
          disconnect: vi.fn(() => Promise.resolve()),
        },
      };
      membersMap.set(userId, m);
    }
    return m;
  };

  const guild = {
    id: GUILD_ID,
    client: { user: { id: BOT_ID } },
    members: {
      me: { permissions: { has: () => true } },
      fetch: vi.fn((id: string) => Promise.resolve(ensureMockMember(id))),
    },
    channels: {
      fetch: vi.fn((id: string) => {
        if (id === CATEGORY_ID) return Promise.resolve(categoryChannel);
        return Promise.resolve(voiceChannels.get(id) ?? null);
      }),
      create: vi.fn((opts: { name: string }) => {
        channelSeq += 1;
        const id = `vc-${channelSeq}`;
        const vc = {
          id,
          type: ChannelType.GuildVoice as const,
          name: opts.name,
          userLimit: 0,
          client: { user: { id: BOT_ID } },
          permissionsFor: () => ({ has: () => true }),
          setName: vi.fn((newName: string) => {
            vc.name = newName;
            return Promise.resolve();
          }),
          setUserLimit: vi.fn((limit: number) => {
            vc.userLimit = limit;
            return Promise.resolve();
          }),
          delete: vi.fn(() => {
            voiceChannels.delete(id);
            return Promise.resolve();
          }),
          permissionOverwrites: { set: vi.fn(() => Promise.resolve()) },
        };
        voiceChannels.set(id, vc);
        return Promise.resolve(vc);
      }),
    },
  };

  return {
    guild: guild as unknown as Guild,
    voiceChannels,
    ensureMockMember,
  };
}

describe('PrivateRoomService', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    vi.useRealTimers();
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
  });

  function setup(startMs = Date.UTC(2026, 5, 1, 12, 0, 0)) {
    let nowMs = startMs;
    const repo = new SqliteRepository(createDatabase(':memory:'));
    const engagement = new EngagementService(repo, { now: () => nowMs });
    const rooms = new PrivateRoomService(repo, engagement, { now: () => nowMs });
    cleanups.push(async () => {
      rooms.dispose();
      await repo.close();
    });

    return {
      engagement,
      rooms,
      advanceMs: (ms: number) => {
        nowMs += ms;
      },
    };
  }

  it('enforces category config, 10 Rep requirement (unspent), 10 VisoPuan 1d price, and 1 room per user', async () => {
    const { engagement, rooms } = setup();
    const { guild } = createMockGuild();

    const noCat = await rooms.purchaseAndCreateRoom({
      guild,
      ownerId: 'u1',
      ownerUsername: 'Ali',
      days: 1,
    });
    expect(noCat.ok).toBe(false);
    if (!noCat.ok) expect(noCat.code).toBe('CATEGORY_NOT_CONFIGURED');

    await engagement.updateGuildSettings(GUILD_ID, { roomCategoryId: CATEGORY_ID });

    await engagement.adjustTestStats(GUILD_ID, 'u1', { repDelta: 9, pointsDelta: 50 });
    const lowRep = await rooms.purchaseAndCreateRoom({
      guild,
      ownerId: 'u1',
      ownerUsername: 'Ali',
      days: 1,
    });
    expect(lowRep.ok).toBe(false);
    if (!lowRep.ok) expect(lowRep.code).toBe('INSUFFICIENT_REP');

    await engagement.adjustTestStats(GUILD_ID, 'u1', { repDelta: 1, pointsDelta: -45 });
    const lowVp = await rooms.purchaseAndCreateRoom({
      guild,
      ownerId: 'u1',
      ownerUsername: 'Ali',
      days: 1,
    });
    expect(lowVp.ok).toBe(false);
    if (!lowVp.ok) expect(lowVp.code).toBe('INSUFFICIENT_POINTS');

    await engagement.adjustTestStats(GUILD_ID, 'u1', { pointsDelta: 5 });
    const created = await rooms.purchaseAndCreateRoom({
      guild,
      ownerId: 'u1',
      ownerUsername: 'Ali',
      days: 1,
    });
    expect(created.ok).toBe(true);
    const profileAfter = await engagement.getProfile(GUILD_ID, 'u1');
    expect(profileAfter.repCount).toBe(10);
    expect(profileAfter.visoPoints).toBe(0);

    await engagement.adjustTestStats(GUILD_ID, 'u1', { pointsDelta: 50 });
    const duplicate = await rooms.purchaseAndCreateRoom({
      guild,
      ownerId: 'u1',
      ownerUsername: 'Ali',
      days: 1,
    });
    expect(duplicate.ok).toBe(false);
    if (!duplicate.ok) expect(duplicate.code).toBe('ALREADY_HAS_ROOM');
  });

  it('enforces owner-only authorization and persists rename, limit, lock, hide, allow, kick, ban, unban, transfer, and delete', async () => {
    const { engagement, rooms } = setup();
    const { guild, ensureMockMember, voiceChannels } = createMockGuild();

    await engagement.updateGuildSettings(GUILD_ID, { roomCategoryId: CATEGORY_ID });
    await engagement.adjustTestStats(GUILD_ID, 'owner1', { repDelta: 10, pointsDelta: 1000 });

    const created = await rooms.purchaseAndCreateRoom({
      guild,
      ownerId: 'owner1',
      ownerUsername: 'Owner',
      days: 7,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const channelId = created.room.channelId;

    const unauthorized = await rooms.toggleLock(guild, channelId, 'intruder');
    expect(unauthorized.ok).toBe(false);
    if (!unauthorized.ok) expect(unauthorized.code).toBe('NOT_OWNER');

    const renamed = await rooms.renameRoom(guild, channelId, 'owner1', 'VIP Lounge');
    expect(renamed.ok).toBe(true);
    if (renamed.ok) expect(renamed.room.channelName).toBe('VIP Lounge');

    const limited = await rooms.setUserLimit(guild, channelId, 'owner1', 5);
    expect(limited.ok).toBe(true);
    if (limited.ok) expect(limited.room.userLimit).toBe(5);

    const locked = await rooms.toggleLock(guild, channelId, 'owner1');
    expect(locked.ok && locked.room.isLocked).toBe(true);

    const hidden = await rooms.toggleHidden(guild, channelId, 'owner1');
    expect(hidden.ok && hidden.room.isHidden).toBe(true);

    const guest = ensureMockMember('guest1');
    guest.voice.channelId = channelId;

    const allowed = await rooms.allowUser(guild, channelId, 'owner1', 'guest1');
    expect(allowed.ok && allowed.room.allowedUserIds).toContain('guest1');

    const banned = await rooms.banUser(guild, channelId, 'owner1', 'guest1');
    expect(banned.ok && banned.room.bannedUserIds).toContain('guest1');
    expect(banned.ok && !banned.room.allowedUserIds.includes('guest1')).toBe(true);
    expect(guest.voice.disconnect).toHaveBeenCalledTimes(1);

    const unbanned = await rooms.unbanUser(guild, channelId, 'owner1', 'guest1');
    expect(unbanned.ok && !unbanned.room.bannedUserIds.includes('guest1')).toBe(true);

    const stored = (await rooms.getRoomByChannel(channelId))!;
    const overwrites = rooms.buildOverwrites(stored, BOT_ID);
    const everyoneOverwrite = overwrites.find((o) => o.id === GUILD_ID);
    expect(everyoneOverwrite?.deny).toContain(PermissionFlagsBits.ViewChannel);
    expect(everyoneOverwrite?.deny).toContain(PermissionFlagsBits.Connect);

    const transferred = await rooms.transferOwnership(guild, channelId, 'owner1', 'guest1');
    expect(transferred.ok && transferred.room.ownerId === 'guest1').toBe(true);
    expect(await rooms.getRoomByOwner(GUILD_ID, 'owner1')).toBeNull();
    expect((await rooms.getRoomByOwner(GUILD_ID, 'guest1'))?.channelId).toBe(channelId);

    const oldOwnerDel = await rooms.deleteRoom(guild, channelId, 'owner1');
    expect(oldOwnerDel.ok).toBe(false);

    const newOwnerDel = await rooms.deleteRoom(guild, channelId, 'guest1');
    expect(newOwnerDel.ok).toBe(true);
    expect(voiceChannels.has(channelId)).toBe(false);
    expect(await rooms.getRoomByChannel(channelId)).toBeNull();
  });

  it('chunks 30-day expiry timers safely past the 32-bit setTimeout limit', async () => {
    vi.useFakeTimers();
    const startMs = Date.UTC(2026, 5, 1, 12, 0, 0);
    vi.setSystemTime(startMs);
    const { engagement, rooms, advanceMs } = setup(startMs);
    const { guild } = createMockGuild();

    await engagement.updateGuildSettings(GUILD_ID, { roomCategoryId: CATEGORY_ID });
    await engagement.adjustTestStats(GUILD_ID, 'u1', { repDelta: 10, pointsDelta: 2000 });

    const created = await rooms.purchaseAndCreateRoom({
      guild,
      ownerId: 'u1',
      ownerUsername: 'LongRoom',
      days: 30,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const onExpired = vi.fn(async (cid: string) => {
      await rooms.removeRoomRecord(cid);
    });
    rooms.scheduleExpiryTimer(created.room, onExpired);

    const twentyFiveDays = 25 * 24 * 60 * 60 * 1000;
    advanceMs(twentyFiveDays);
    await vi.advanceTimersByTimeAsync(twentyFiveDays);
    expect(onExpired).not.toHaveBeenCalled();
    expect(await rooms.getRoomByChannel(created.room.channelId)).not.toBeNull();

    const fiveDays = 5 * 24 * 60 * 60 * 1000;
    advanceMs(fiveDays);
    await vi.advanceTimersByTimeAsync(fiveDays);
    expect(onExpired).toHaveBeenCalledWith(created.room.channelId);
    expect(await rooms.getRoomByChannel(created.room.channelId)).toBeNull();
  });
});
