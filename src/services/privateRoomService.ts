import {
  ChannelType,
  OverwriteType,
  PermissionFlagsBits,
  type CategoryChannel,
  type Client,
  type Guild,
  type OverwriteResolvable,
  type VoiceChannel,
} from 'discord.js';
import type { VisoClient } from '../client/VisoClient.js';
import { ECONOMY_CONFIG, type RoomDurationDays } from '../config/economy.js';
import type { BotRepository } from '../db/repository.js';
import type { GuildSettings, PrivateRoom, RoomPreset } from '../db/types.js';
import { dispatchAuditLog } from '../utils/auditLog.js';
import { logger } from '../utils/logger.js';
import { buildRoomExpiryWarningCard, buildRoomKnockRequestCard } from '../utils/roomUi.js';
import { UI_COLORS, v2Payload } from '../utils/ui.js';
import type { EngagementService } from './engagementService.js';

export type { PrivateRoom };

const DAY_MS = 24 * 60 * 60 * 1000;
const WARNING_BEFORE_EXPIRY_MS = 60 * 60 * 1000;
const WARNING_SWEEP_INTERVAL_MS = 5 * 60 * 1000;
const KNOCK_COOLDOWN_MS = 2 * 60 * 1000;
/** Node.js setTimeout max 32-bit signed delay (~24.8 days); chunk safely below it. */
const MAX_TIMEOUT_MS = 2_000_000_000;

export type RoomActionErrorCode =
  | 'ROOM_NOT_FOUND'
  | 'NOT_OWNER'
  | 'CATEGORY_NOT_CONFIGURED'
  | 'CATEGORY_NOT_FOUND'
  | 'MISSING_BOT_PERMISSIONS'
  | 'INSUFFICIENT_REP'
  | 'ALREADY_HAS_ROOM'
  | 'INSUFFICIENT_POINTS'
  | 'INVALID_NAME'
  | 'INVALID_LIMIT'
  | 'CANNOT_TARGET_OWNER'
  | 'CANNOT_TARGET_MODERATOR'
  | 'MODERATOR_LIMIT_REACHED'
  | 'ALREADY_MODERATOR'
  | 'NOT_MODERATOR'
  | 'TARGET_IS_BOT'
  | 'TARGET_ALREADY_HAS_ROOM'
  | 'DISCORD_API_ERROR';

export function isRoomOwner(room: PrivateRoom, userId: string): boolean {
  return room.ownerId === userId;
}

export function isRoomModerator(room: PrivateRoom, userId: string): boolean {
  return room.moderatorUserIds.includes(userId);
}

export function canManageRoom(room: PrivateRoom, userId: string): boolean {
  return isRoomOwner(room, userId) || isRoomModerator(room, userId);
}

export type RoomActionResult<T = PrivateRoom> =
  | { ok: true; room: T; extra?: string }
  | {
      ok: false;
      code: RoomActionErrorCode;
      message: string;
    };

const REQUIRED_BOT_PERMISSIONS = [
  { flag: PermissionFlagsBits.ViewChannel, label: 'Kanalları Görüntüle' },
  { flag: PermissionFlagsBits.ManageChannels, label: 'Kanalları Yönet' },
  { flag: PermissionFlagsBits.ManageRoles, label: 'Rolleri/İzinleri Yönet' },
  { flag: PermissionFlagsBits.MoveMembers, label: 'Üyeleri Taşı' },
  { flag: PermissionFlagsBits.SendMessages, label: 'Mesaj Gönder' },
] as const;

export function getRoomPrice(settings: GuildSettings, days: RoomDurationDays): number {
  if (days === 1) return settings.roomPrice1d;
  if (days === 7) return settings.roomPrice7d;
  return settings.roomPrice30d;
}

export class PrivateRoomService {
  private readonly repo: BotRepository;
  private readonly engagement: EngagementService;
  private readonly now: () => number;
  private readonly expiryTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly knockCooldowns = new Map<string, number>();
  private warningSweepTimer: ReturnType<typeof setInterval> | null = null;
  private client: Client | null = null;

  constructor(
    repo: BotRepository,
    engagement: EngagementService,
    options?: { now?: () => number },
  ) {
    this.repo = repo;
    this.engagement = engagement;
    this.now = options?.now ?? (() => Date.now());
  }

  getRoomByChannel(channelId: string): Promise<PrivateRoom | null> {
    return this.repo.getRoomByChannel(channelId);
  }

  getRoomByOwner(guildId: string, ownerId: string): Promise<PrivateRoom | null> {
    return this.repo.getRoomByOwner(guildId, ownerId);
  }

  getRoomsByModerator(guildId: string, userId: string): Promise<PrivateRoom[]> {
    return this.repo.getRoomsByModerator(guildId, userId);
  }

  async findManagedRoom(
    guildId: string,
    userId: string,
    activeVoiceChannelId?: string | null,
  ): Promise<PrivateRoom | null> {
    if (activeVoiceChannelId) {
      const current = await this.getRoomByChannel(activeVoiceChannelId);
      if (current && current.guildId === guildId && canManageRoom(current, userId)) {
        return current;
      }
    }

    const owned = await this.getRoomByOwner(guildId, userId);
    if (owned) return owned;

    const moderated = await this.getRoomsByModerator(guildId, userId);
    return moderated[0] ?? null;
  }

  getAllRooms(): Promise<PrivateRoom[]> {
    return this.repo.getAllRooms();
  }

  async saveRoom(room: PrivateRoom): Promise<PrivateRoom> {
    const updated: PrivateRoom = { ...room, updatedAt: this.now() };
    await this.repo.updateRoom(updated);
    return updated;
  }

  async removeRoomRecord(channelId: string): Promise<void> {
    this.cancelExpiryTimer(channelId);
    await this.repo.deleteRoomRecord(channelId);
  }

  checkBotPermissions(guild: Guild, target?: CategoryChannel | VoiceChannel): string[] {
    const me = guild.members.me;
    if (!me) return ['Bot sunucu üyesi bilgisi alınamadı'];

    const perms = target ? target.permissionsFor(me) : me.permissions;
    return REQUIRED_BOT_PERMISSIONS.filter((req) => !perms.has(req.flag)).map((req) => req.label);
  }

  buildOverwrites(room: PrivateRoom, botId: string): OverwriteResolvable[] {
    const overwrites: OverwriteResolvable[] = [];

    const everyoneDeny = [];
    if (room.isHidden) everyoneDeny.push(PermissionFlagsBits.ViewChannel);
    if (room.isLocked) everyoneDeny.push(PermissionFlagsBits.Connect);
    if (everyoneDeny.length > 0) {
      overwrites.push({
        id: room.guildId,
        type: OverwriteType.Role,
        deny: everyoneDeny,
      });
    }

    overwrites.push({
      id: botId,
      type: OverwriteType.Member,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.Connect,
        PermissionFlagsBits.ManageChannels,
        PermissionFlagsBits.ManageRoles,
        PermissionFlagsBits.MoveMembers,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.EmbedLinks,
      ],
    });

    overwrites.push({
      id: room.ownerId,
      type: OverwriteType.Member,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.Connect,
        PermissionFlagsBits.Speak,
        PermissionFlagsBits.Stream,
        PermissionFlagsBits.UseVAD,
        PermissionFlagsBits.PrioritySpeaker,
        PermissionFlagsBits.MuteMembers,
        PermissionFlagsBits.DeafenMembers,
        PermissionFlagsBits.MoveMembers,
        PermissionFlagsBits.SendMessages,
      ],
    });

    for (const modId of room.moderatorUserIds) {
      if (modId === room.ownerId || room.bannedUserIds.includes(modId)) continue;
      overwrites.push({
        id: modId,
        type: OverwriteType.Member,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.Connect,
          PermissionFlagsBits.Speak,
          PermissionFlagsBits.Stream,
          PermissionFlagsBits.UseVAD,
          PermissionFlagsBits.MuteMembers,
          PermissionFlagsBits.DeafenMembers,
          PermissionFlagsBits.MoveMembers,
          PermissionFlagsBits.SendMessages,
        ],
      });
    }

    for (const allowedId of room.allowedUserIds) {
      if (
        allowedId === room.ownerId ||
        room.moderatorUserIds.includes(allowedId) ||
        room.bannedUserIds.includes(allowedId)
      ) {
        continue;
      }
      overwrites.push({
        id: allowedId,
        type: OverwriteType.Member,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.Connect,
          PermissionFlagsBits.SendMessages,
        ],
      });
    }

    for (const bannedId of room.bannedUserIds) {
      if (bannedId === room.ownerId) continue;
      overwrites.push({
        id: bannedId,
        type: OverwriteType.Member,
        deny: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.Connect,
          PermissionFlagsBits.Speak,
          PermissionFlagsBits.SendMessages,
        ],
      });
    }

    return overwrites;
  }

  private cancelExpiryTimer(channelId: string): void {
    const existing = this.expiryTimers.get(channelId);
    if (existing) {
      clearTimeout(existing);
      this.expiryTimers.delete(channelId);
    }
  }

  scheduleExpiryTimer(room: PrivateRoom, onExpired?: (channelId: string) => Promise<void>): void {
    this.cancelExpiryTimer(room.channelId);

    const remaining = room.expiresAt - this.now();
    const delay = Math.max(0, Math.min(remaining, MAX_TIMEOUT_MS));

    const timer = setTimeout(() => {
      this.expiryTimers.delete(room.channelId);
      void (async () => {
        const latest = await this.getRoomByChannel(room.channelId);
        if (!latest) return;

        if (this.now() < latest.expiresAt) {
          this.scheduleExpiryTimer(latest, onExpired);
          return;
        }

        if (onExpired) {
          await onExpired(latest.channelId);
        } else {
          await this.expireRoom(latest.channelId);
        }
      })();
    }, delay);
    timer.unref();

    this.expiryTimers.set(room.channelId, timer);
  }

  async expireRoom(channelId: string): Promise<void> {
    const room = await this.getRoomByChannel(channelId);
    if (!room) return;

    await this.removeRoomRecord(channelId);

    if (!this.client) return;
    try {
      const channel = await this.client.channels.fetch(channelId).catch(() => null);
      if (channel && channel.isVoiceBased()) {
        await channel.delete('Özel oda kiralama süresi doldu');
      }
      logger.info(
        { channelId, guildId: room.guildId, ownerId: room.ownerId },
        'Expired private room deleted',
      );
      void dispatchAuditLog(this.client as VisoClient, room.guildId, {
        title: '⏳ Özel Oda Süresi Doldu',
        description: `<@${room.ownerId}> üyesinin \`${room.channelName}\` özel odası süresi dolduğu için silindi.`,
        color: UI_COLORS.amber,
      });
    } catch (err) {
      logger.warn({ err, channelId }, 'Failed to delete expired private room channel');
    }
  }

  async runExpiryWarningSweep(): Promise<void> {
    if (!this.client) return;
    const nowMs = this.now();
    try {
      const rooms = await this.getAllRooms();
      for (const room of rooms) {
        if (
          room.expiryWarned ||
          room.expiresAt <= nowMs ||
          room.expiresAt - nowMs > WARNING_BEFORE_EXPIRY_MS
        ) {
          continue;
        }
        await this.saveRoom({ ...room, expiryWarned: true });
        const channel = await this.client.channels.fetch(room.channelId).catch(() => null);
        if (!channel || channel.type !== ChannelType.GuildVoice) continue;
        await channel
          .send({
            ...v2Payload(buildRoomExpiryWarningCard(room)),
            allowedMentions: { users: [room.ownerId] },
          })
          .catch(() => {});
      }
    } catch (err) {
      logger.debug({ err }, 'Error running private room expiry warning sweep');
    }
  }

  async syncRoomsOnStartup(client: Client): Promise<void> {
    this.client = client;
    const rooms = await this.getAllRooms();
    let cleaned = 0;
    let expired = 0;
    let active = 0;

    for (const room of rooms) {
      const guild = await client.guilds.fetch(room.guildId).catch(() => null);
      if (!guild) {
        await this.removeRoomRecord(room.channelId);
        cleaned += 1;
        continue;
      }

      const channel = await guild.channels.fetch(room.channelId).catch(() => null);
      if (!channel || channel.type !== ChannelType.GuildVoice) {
        await this.removeRoomRecord(room.channelId);
        cleaned += 1;
        continue;
      }

      if (this.now() >= room.expiresAt) {
        await this.expireRoom(room.channelId);
        expired += 1;
        continue;
      }

      this.scheduleExpiryTimer(room);
      active += 1;
    }

    if (this.warningSweepTimer) clearInterval(this.warningSweepTimer);
    this.warningSweepTimer = setInterval(() => {
      void this.runExpiryWarningSweep();
    }, WARNING_SWEEP_INTERVAL_MS);
    this.warningSweepTimer.unref();
    void this.runExpiryWarningSweep();

    logger.info({ active, expired, cleaned }, 'Synchronized private rooms on startup');
  }

  async purchaseAndCreateRoom(params: {
    guild: Guild;
    ownerId: string;
    ownerUsername: string;
    days: RoomDurationDays;
    customName?: string;
  }): Promise<RoomActionResult> {
    const { guild, ownerId, ownerUsername, days } = params;
    const botId = guild.client.user?.id;
    if (!botId) {
      return {
        ok: false,
        code: 'DISCORD_API_ERROR',
        message: 'Bot istemci bilgisi hazır değil.',
      };
    }

    const settings = await this.engagement.getGuildSettings(guild.id);
    if (!settings.roomCategoryId) {
      return {
        ok: false,
        code: 'CATEGORY_NOT_CONFIGURED',
        message:
          'Özel oda kategorisi henüz ayarlanmamış. Bir yönetici `/oda-ayar kategori` ile kategori seçmeli.',
      };
    }

    const category = await guild.channels.fetch(settings.roomCategoryId).catch(() => null);
    if (!category || category.type !== ChannelType.GuildCategory) {
      return {
        ok: false,
        code: 'CATEGORY_NOT_FOUND',
        message:
          'Ayarlı özel oda kategorisi bulunamadı veya silinmiş. Yönetici `/oda-ayar kategori` ile güncellemelidir.',
      };
    }

    const missingPerms = this.checkBotPermissions(guild, category);
    if (missingPerms.length > 0) {
      return {
        ok: false,
        code: 'MISSING_BOT_PERMISSIONS',
        message: `Botun bu kategori için şu yetkileri eksik: **${missingPerms.join(', ')}**`,
      };
    }

    const profile = await this.engagement.getProfile(guild.id, ownerId);
    if (profile.repCount < settings.roomMinRep) {
      return {
        ok: false,
        code: 'INSUFFICIENT_REP',
        message: `Özel oda açabilmek için en az **${settings.roomMinRep} Rep** gerekir. Mevcut Rep'in: **${profile.repCount}**`,
      };
    }

    const existing = await this.getRoomByOwner(guild.id, ownerId);
    if (existing) {
      const stillExists = await guild.channels.fetch(existing.channelId).catch(() => null);
      if (stillExists && stillExists.type === ChannelType.GuildVoice) {
        return {
          ok: false,
          code: 'ALREADY_HAS_ROOM',
          message: `Zaten aktif bir özel odan var: <#${existing.channelId}>. Kontrol paneli için \`/oda panel\`, süre uzatmak için \`/oda uzat\` kullanabilirsin.`,
        };
      }
      await this.removeRoomRecord(existing.channelId);
    }

    const price = getRoomPrice(settings, days);
    const spendResult = await this.engagement.spendVisoPoints(
      guild.id,
      ownerId,
      price,
      `private_room_create:${days}d`,
    );
    if (!spendResult.ok) {
      return {
        ok: false,
        code: 'INSUFFICIENT_POINTS',
        message: `${days} günlük özel oda fiyatı **${price} ${ECONOMY_CONFIG.currencyName}**. Mevcut bakiyen: **${spendResult.currentBalance} ${ECONOMY_CONFIG.currencyName}**.`,
      };
    }

    const rawName = params.customName?.trim() || `🔊 ${ownerUsername} Odası`;
    const channelName = rawName.slice(0, ECONOMY_CONFIG.privateRooms.maxNameLength);
    const nowMs = this.now();
    const expiresAt = nowMs + days * DAY_MS;

    const draftRoom: PrivateRoom = {
      channelId: '',
      guildId: guild.id,
      ownerId,
      channelName,
      userLimit: 0,
      isLocked: false,
      isHidden: false,
      bannedUserIds: [],
      allowedUserIds: [],
      moderatorUserIds: [],
      controlMessageId: null,
      expiresAt,
      expiryWarned: false,
      createdAt: nowMs,
      updatedAt: nowMs,
    };

    let createdChannel: VoiceChannel;
    try {
      createdChannel = await guild.channels.create({
        name: channelName,
        type: ChannelType.GuildVoice,
        parent: category.id,
        permissionOverwrites: this.buildOverwrites(draftRoom, botId),
        reason: `VisoBot özel oda satın alma (${days} gün) — ${ownerId}`,
      });
    } catch (err) {
      logger.error({ err, guildId: guild.id, ownerId }, 'Failed to create private voice channel');
      await this.engagement.refundVisoPoints(guild.id, ownerId, price, 'private_room_refund');
      return {
        ok: false,
        code: 'DISCORD_API_ERROR',
        message:
          'Discord ses kanalı oluşturulurken bir hata oluştu (yetki veya kanal limiti). VisoPuan bakiyen iade edildi.',
      };
    }

    const room: PrivateRoom = { ...draftRoom, channelId: createdChannel.id };
    await this.repo.insertRoom(room);
    this.scheduleExpiryTimer(room);

    try {
      const member = await guild.members.fetch(ownerId).catch(() => null);
      if (member?.voice.channelId) {
        await member.voice.setChannel(createdChannel);
      }
    } catch (err) {
      logger.debug({ err, ownerId }, 'Could not auto-move member to newly purchased room');
    }

    return { ok: true, room };
  }

  async extendRoom(
    guildId: string,
    ownerId: string,
    days: RoomDurationDays,
  ): Promise<RoomActionResult> {
    const room = await this.getRoomByOwner(guildId, ownerId);
    if (!room) {
      return {
        ok: false,
        code: 'ROOM_NOT_FOUND',
        message: 'Aktif bir özel odan bulunamadı. Açmak için `/oda aç` kullanabilirsin.',
      };
    }

    const settings = await this.engagement.getGuildSettings(guildId);
    const price = getRoomPrice(settings, days);
    const spendResult = await this.engagement.spendVisoPoints(
      guildId,
      ownerId,
      price,
      `private_room_extend:${days}d`,
    );
    if (!spendResult.ok) {
      return {
        ok: false,
        code: 'INSUFFICIENT_POINTS',
        message: `Süreyi ${days} gün uzatmak için **${price} ${ECONOMY_CONFIG.currencyName}** gerekir. Bakiyen: **${spendResult.currentBalance} ${ECONOMY_CONFIG.currencyName}**.`,
      };
    }

    const baseTime = Math.max(this.now(), room.expiresAt);
    const updated = await this.saveRoom({
      ...room,
      expiresAt: baseTime + days * DAY_MS,
      expiryWarned: false,
    });
    this.scheduleExpiryTimer(updated);
    return { ok: true, room: updated };
  }

  async saveRoomPreset(guildId: string, ownerId: string, room: PrivateRoom): Promise<RoomPreset> {
    const preset: RoomPreset = {
      channelName: room.channelName,
      userLimit: room.userLimit,
      moderatorUserIds: [...room.moderatorUserIds],
    };
    await this.engagement.updateUserPreferences(guildId, ownerId, { roomPreset: preset });
    return preset;
  }

  async applyRoomPreset(
    guild: Guild,
    channelId: string,
    ownerId: string,
  ): Promise<RoomActionResult> {
    const resolved = await this.resolveAuthorizedVoiceChannel(guild, channelId, ownerId, 'owner');
    if (!resolved.ok) return resolved;

    const profile = await this.engagement.getProfile(guild.id, ownerId);
    const preset = profile.roomPreset;
    if (!preset) {
      return {
        ok: false,
        code: 'ROOM_NOT_FOUND',
        message:
          'Henüz kayıtlı bir loca şablonun yok. Önce paneldeki **💾 Şablon Kaydet** butonuna basarak mevcut ayarlarını kaydedebilirsin.',
      };
    }

    const { room, channel } = resolved.room;
    const validName = preset.channelName.trim().slice(0, ECONOMY_CONFIG.privateRooms.maxNameLength);
    const validLimit = Math.max(0, Math.min(99, Math.trunc(preset.userLimit)));
    const validMods = preset.moderatorUserIds
      .filter((id) => id !== ownerId && !room.bannedUserIds.includes(id))
      .slice(0, ECONOMY_CONFIG.privateRooms.maxModerators);

    const nextRoom: PrivateRoom = {
      ...room,
      channelName: validName.length >= 2 ? validName : room.channelName,
      userLimit: validLimit,
      moderatorUserIds: validMods,
    };

    try {
      if (nextRoom.channelName !== room.channelName) {
        await channel.setName(nextRoom.channelName, 'Kayıtlı loca şablonu yüklendi');
      }
      if (nextRoom.userLimit !== room.userLimit) {
        await channel.setUserLimit(nextRoom.userLimit, 'Kayıtlı loca şablonu yüklendi');
      }
      await this.syncDiscordOverwrites(channel, nextRoom);
    } catch (err) {
      logger.warn({ err, channelId }, 'Failed applying room preset on Discord');
      return {
        ok: false,
        code: 'DISCORD_API_ERROR',
        message: 'Şablon Discord kanalına uygulanırken bir hata oluştu (rate limit olabilir).',
      };
    }

    return { ok: true, room: await this.saveRoom(nextRoom) };
  }

  async knockRoom(params: {
    guild: Guild;
    channelId: string;
    requesterId: string;
    requesterName: string;
  }): Promise<{ ok: boolean; message: string }> {
    const { guild, channelId, requesterId, requesterName } = params;
    const room = await this.getRoomByChannel(channelId);
    if (!room || room.guildId !== guild.id) {
      return { ok: false, message: 'Bu ses kanalı aktif bir özel loca değil.' };
    }
    if (room.isHidden) {
      return {
        ok: false,
        message: 'Gizli odalara kapı çalınamaz; oda sahibinin seni eklemesi gerekir.',
      };
    }
    if (!room.isLocked) {
      return {
        ok: false,
        message: `<#${room.channelId}> odası zaten herkese açık, doğrudan katılabilirsin!`,
      };
    }
    if (canManageRoom(room, requesterId) || room.allowedUserIds.includes(requesterId)) {
      return { ok: false, message: `<#${room.channelId}> odasına zaten giriş iznin bulunuyor!` };
    }
    if (room.bannedUserIds.includes(requesterId)) {
      return { ok: false, message: 'Bu odadan engellendiğin için katılma isteği gönderemezsin.' };
    }

    const key = `${channelId}:${requesterId}`;
    const lastKnock = this.knockCooldowns.get(key) ?? 0;
    const nowMs = this.now();
    if (nowMs - lastKnock < KNOCK_COOLDOWN_MS) {
      const waitSec = Math.ceil((KNOCK_COOLDOWN_MS - (nowMs - lastKnock)) / 1000);
      return {
        ok: false,
        message: `Bu odanın kapısını az önce çaldın! Tekrar istek göndermek için **${waitSec} saniye** bekle.`,
      };
    }

    const channel = await guild.channels.fetch(channelId).catch(() => null);
    if (!channel || channel.type !== ChannelType.GuildVoice) {
      return { ok: false, message: 'Oda kanalı Discord üzerinde bulunamadı.' };
    }

    try {
      const knockCard = buildRoomKnockRequestCard({
        room,
        requesterId,
        requesterName,
      });
      await channel.send({
        ...v2Payload(knockCard),
        allowedMentions: { users: [room.ownerId, ...room.moderatorUserIds] },
      });
      this.knockCooldowns.set(key, nowMs);
      return {
        ok: true,
        message: `🚪 <#${room.channelId}> odasının kapısını çaldın! Oda sahibi veya moderatörler onayladığında doğrudan katılabilirsin.`,
      };
    } catch (err) {
      logger.warn({ err, channelId }, 'Failed sending room knock card');
      return { ok: false, message: 'Oda sohbetine katılma isteği gönderilemedi.' };
    }
  }

  private async resolveAuthorizedVoiceChannel(
    guild: Guild,
    channelId: string,
    actorId: string,
    requiredAccess: 'owner' | 'manager',
  ): Promise<RoomActionResult<{ room: PrivateRoom; channel: VoiceChannel }>> {
    const room = await this.getRoomByChannel(channelId);
    if (!room || room.guildId !== guild.id) {
      return {
        ok: false,
        code: 'ROOM_NOT_FOUND',
        message: 'Bu özel oda artık mevcut değil veya süresi dolmuş.',
      };
    }

    if (requiredAccess === 'owner' && !isRoomOwner(room, actorId)) {
      return {
        ok: false,
        code: 'NOT_OWNER',
        message: `Bu işlemi yalnızca oda sahibi (<@${room.ownerId}>) yapabilir.`,
      };
    }

    if (requiredAccess === 'manager' && !canManageRoom(room, actorId)) {
      return {
        ok: false,
        code: 'NOT_OWNER',
        message: `Bu odayı yalnızca oda sahibi (<@${room.ownerId}>) veya oda moderatörleri yönetebilir.`,
      };
    }

    const channel = await guild.channels.fetch(channelId).catch(() => null);
    if (!channel || channel.type !== ChannelType.GuildVoice) {
      await this.removeRoomRecord(channelId);
      return {
        ok: false,
        code: 'ROOM_NOT_FOUND',
        message: 'Oda kanalı Discord üzerinde silinmiş görünüyor; veritabanı kaydı temizlendi.',
      };
    }

    const missingPerms = this.checkBotPermissions(guild, channel);
    if (missingPerms.length > 0) {
      return {
        ok: false,
        code: 'MISSING_BOT_PERMISSIONS',
        message: `Botun bu kanalda şu yetkileri eksik: **${missingPerms.join(', ')}**`,
      };
    }

    return { ok: true, room: { room, channel } };
  }

  private async syncDiscordOverwrites(channel: VoiceChannel, room: PrivateRoom): Promise<void> {
    const botId = channel.client.user?.id;
    if (!botId) return;
    await channel.permissionOverwrites.set(this.buildOverwrites(room, botId));
  }

  async renameRoom(
    guild: Guild,
    channelId: string,
    actorId: string,
    newName: string,
  ): Promise<RoomActionResult> {
    const trimmed = newName.trim();
    if (trimmed.length < 2 || trimmed.length > ECONOMY_CONFIG.privateRooms.maxNameLength) {
      return {
        ok: false,
        code: 'INVALID_NAME',
        message: `Oda ismi 2 ile ${ECONOMY_CONFIG.privateRooms.maxNameLength} karakter arasında olmalıdır.`,
      };
    }

    const resolved = await this.resolveAuthorizedVoiceChannel(guild, channelId, actorId, 'manager');
    if (!resolved.ok) return resolved;

    const { room, channel } = resolved.room;
    const roleLabel = isRoomOwner(room, actorId) ? 'Oda sahibi' : 'Oda moderatörü';
    try {
      await channel.setName(trimmed, `${roleLabel} (${actorId}) isim değiştirdi`);
    } catch (err) {
      logger.warn({ err, channelId }, 'Failed to rename voice channel');
      return {
        ok: false,
        code: 'DISCORD_API_ERROR',
        message: 'Discord kanal adı değiştirilemedi (rate limit veya yetki hatası).',
      };
    }

    return { ok: true, room: await this.saveRoom({ ...room, channelName: trimmed }) };
  }

  async setUserLimit(
    guild: Guild,
    channelId: string,
    actorId: string,
    limit: number,
  ): Promise<RoomActionResult> {
    if (!Number.isInteger(limit) || limit < 0 || limit > 99) {
      return {
        ok: false,
        code: 'INVALID_LIMIT',
        message: 'Kullanıcı limiti `0` (limitsiz) ile `99` arasında bir tam sayı olmalıdır.',
      };
    }

    const resolved = await this.resolveAuthorizedVoiceChannel(guild, channelId, actorId, 'manager');
    if (!resolved.ok) return resolved;

    const { room, channel } = resolved.room;
    const roleLabel = isRoomOwner(room, actorId) ? 'Oda sahibi' : 'Oda moderatörü';
    try {
      await channel.setUserLimit(limit, `${roleLabel} (${actorId}) limit güncelledi`);
    } catch (err) {
      logger.warn({ err, channelId }, 'Failed to update voice channel limit');
      return {
        ok: false,
        code: 'DISCORD_API_ERROR',
        message: 'Kullanıcı limiti güncellenemedi.',
      };
    }

    return { ok: true, room: await this.saveRoom({ ...room, userLimit: limit }) };
  }

  async toggleLock(guild: Guild, channelId: string, actorId: string): Promise<RoomActionResult> {
    const resolved = await this.resolveAuthorizedVoiceChannel(guild, channelId, actorId, 'manager');
    if (!resolved.ok) return resolved;

    const { room, channel } = resolved.room;
    const nextRoom: PrivateRoom = { ...room, isLocked: !room.isLocked };

    try {
      await this.syncDiscordOverwrites(channel, nextRoom);
    } catch (err) {
      logger.warn({ err, channelId }, 'Failed to toggle lock');
      return {
        ok: false,
        code: 'DISCORD_API_ERROR',
        message: 'Kanal kilit durumu güncellenemedi.',
      };
    }

    return { ok: true, room: await this.saveRoom(nextRoom) };
  }

  async toggleHidden(guild: Guild, channelId: string, actorId: string): Promise<RoomActionResult> {
    const resolved = await this.resolveAuthorizedVoiceChannel(guild, channelId, actorId, 'manager');
    if (!resolved.ok) return resolved;

    const { room, channel } = resolved.room;
    const nextRoom: PrivateRoom = { ...room, isHidden: !room.isHidden };

    try {
      await this.syncDiscordOverwrites(channel, nextRoom);
    } catch (err) {
      logger.warn({ err, channelId }, 'Failed to toggle hidden state');
      return {
        ok: false,
        code: 'DISCORD_API_ERROR',
        message: 'Kanal görünürlük durumu güncellenemedi.',
      };
    }

    return { ok: true, room: await this.saveRoom(nextRoom) };
  }

  async allowUser(
    guild: Guild,
    channelId: string,
    actorId: string,
    targetUserId: string,
  ): Promise<RoomActionResult> {
    const resolved = await this.resolveAuthorizedVoiceChannel(guild, channelId, actorId, 'manager');
    if (!resolved.ok) return resolved;

    const { room, channel } = resolved.room;
    if (targetUserId === room.ownerId) {
      return {
        ok: false,
        code: 'CANNOT_TARGET_OWNER',
        message: 'Oda sahibi zaten tüm izinlere sahip.',
      };
    }

    if (targetUserId === actorId || isRoomModerator(room, targetUserId)) {
      return {
        ok: false,
        code: 'CANNOT_TARGET_MODERATOR',
        message: 'Bu üye zaten oda moderatörü ve tüm erişim izinlerine sahip.',
      };
    }

    const nextBanned = room.bannedUserIds.filter((id) => id !== targetUserId);
    const nextAllowed = room.allowedUserIds.includes(targetUserId)
      ? room.allowedUserIds
      : [...room.allowedUserIds, targetUserId];

    const nextRoom: PrivateRoom = {
      ...room,
      bannedUserIds: nextBanned,
      allowedUserIds: nextAllowed,
    };

    try {
      await this.syncDiscordOverwrites(channel, nextRoom);
    } catch (err) {
      logger.warn({ err, channelId }, 'Failed to allow user in room');
      return {
        ok: false,
        code: 'DISCORD_API_ERROR',
        message: 'Kullanıcıya izin verilemedi.',
      };
    }

    return { ok: true, room: await this.saveRoom(nextRoom) };
  }

  async allowUsers(
    guild: Guild,
    channelId: string,
    actorId: string,
    targetUserIds: string[],
  ): Promise<
    | {
        ok: true;
        room: PrivateRoom;
        addedIds: string[];
        alreadyAllowedIds: string[];
        skippedIds: string[];
      }
    | { ok: false; code: RoomActionErrorCode; message: string }
  > {
    const resolved = await this.resolveAuthorizedVoiceChannel(guild, channelId, actorId, 'manager');
    if (!resolved.ok) return resolved;

    const { room, channel } = resolved.room;
    const uniqueTargets = Array.from(new Set(targetUserIds));
    const addedIds: string[] = [];
    const alreadyAllowedIds: string[] = [];
    const skippedIds: string[] = [];

    let nextBanned = [...room.bannedUserIds];
    const nextAllowed = [...room.allowedUserIds];

    for (const targetUserId of uniqueTargets) {
      if (
        targetUserId === room.ownerId ||
        targetUserId === actorId ||
        isRoomModerator(room, targetUserId)
      ) {
        skippedIds.push(targetUserId);
        continue;
      }

      if (nextAllowed.includes(targetUserId)) {
        // Still remove from banned if somehow present
        if (nextBanned.includes(targetUserId)) {
          nextBanned = nextBanned.filter((id) => id !== targetUserId);
        }
        alreadyAllowedIds.push(targetUserId);
        continue;
      }

      nextBanned = nextBanned.filter((id) => id !== targetUserId);
      nextAllowed.push(targetUserId);
      addedIds.push(targetUserId);
    }

    if (addedIds.length === 0 && nextBanned.length === room.bannedUserIds.length) {
      return { ok: true, room, addedIds, alreadyAllowedIds, skippedIds };
    }

    const nextRoom: PrivateRoom = {
      ...room,
      bannedUserIds: nextBanned,
      allowedUserIds: nextAllowed,
    };

    try {
      await this.syncDiscordOverwrites(channel, nextRoom);
    } catch (err) {
      logger.warn({ err, channelId }, 'Failed to batch allow users in room');
      return {
        ok: false,
        code: 'DISCORD_API_ERROR',
        message: 'Kullanıcılara izin verilirken bir hata oluştu.',
      };
    }

    const saved = await this.saveRoom(nextRoom);
    return { ok: true, room: saved, addedIds, alreadyAllowedIds, skippedIds };
  }

  async kickUser(
    guild: Guild,
    channelId: string,
    actorId: string,
    targetUserId: string,
  ): Promise<RoomActionResult> {
    if (targetUserId === actorId) {
      return {
        ok: false,
        code: 'CANNOT_TARGET_OWNER',
        message: 'Kendini odadan çıkaramazsın.',
      };
    }

    const resolved = await this.resolveAuthorizedVoiceChannel(guild, channelId, actorId, 'manager');
    if (!resolved.ok) return resolved;

    const { room, channel } = resolved.room;
    if (targetUserId === room.ownerId) {
      return {
        ok: false,
        code: 'CANNOT_TARGET_OWNER',
        message: 'Oda sahibini odadan çıkaramazsın.',
      };
    }

    if (!isRoomOwner(room, actorId) && isRoomModerator(room, targetUserId)) {
      return {
        ok: false,
        code: 'CANNOT_TARGET_MODERATOR',
        message: 'Diğer oda moderatörlerini yalnızca oda sahibi çıkarabilir.',
      };
    }

    const nextAllowed = room.allowedUserIds.filter((id) => id !== targetUserId);
    const nextRoom: PrivateRoom = { ...room, allowedUserIds: nextAllowed };
    const roleLabel = isRoomOwner(room, actorId) ? 'Oda sahibi' : 'Oda moderatörü';

    try {
      await this.syncDiscordOverwrites(channel, nextRoom);
      const member = await guild.members.fetch(targetUserId).catch(() => null);
      if (member?.voice.channelId === channelId) {
        await member.voice.disconnect(`${roleLabel} (${actorId}) tarafından çıkarıldı`);
      }
    } catch (err) {
      logger.warn({ err, channelId }, 'Failed to kick user from room');
      return {
        ok: false,
        code: 'DISCORD_API_ERROR',
        message: 'Kullanıcı odadan çıkarılırken bir hata oluştu.',
      };
    }

    return { ok: true, room: await this.saveRoom(nextRoom) };
  }

  async removeAllowedUsers(
    guild: Guild,
    channelId: string,
    actorId: string,
    targetUserIds: string[],
  ): Promise<
    | { ok: true; room: PrivateRoom; removedIds: string[]; disconnectedIds: string[] }
    | { ok: false; code: RoomActionErrorCode; message: string }
  > {
    const resolved = await this.resolveAuthorizedVoiceChannel(guild, channelId, actorId, 'manager');
    if (!resolved.ok) return resolved;

    const { room, channel } = resolved.room;
    const uniqueTargets = Array.from(new Set(targetUserIds));
    const removedSet = new Set<string>();
    const disconnectedIds: string[] = [];

    for (const targetUserId of uniqueTargets) {
      if (targetUserId === room.ownerId || targetUserId === actorId) continue;
      if (!isRoomOwner(room, actorId) && isRoomModerator(room, targetUserId)) continue;
      if (room.allowedUserIds.includes(targetUserId)) {
        removedSet.add(targetUserId);
      }
    }

    if (removedSet.size === 0) {
      return { ok: true, room, removedIds: [], disconnectedIds: [] };
    }

    const nextAllowed = room.allowedUserIds.filter((id) => !removedSet.has(id));
    const nextRoom: PrivateRoom = { ...room, allowedUserIds: nextAllowed };
    const roleLabel = isRoomOwner(room, actorId) ? 'Oda sahibi' : 'Oda moderatörü';

    try {
      await this.syncDiscordOverwrites(channel, nextRoom);
      for (const targetUserId of removedSet) {
        const member = channel.members.get(targetUserId);
        if (member) {
          await member.voice
            .disconnect(`${roleLabel} (${actorId}) tarafından kişi listesinden silindi`)
            .catch(() => {});
          disconnectedIds.push(targetUserId);
        }
      }
    } catch (err) {
      logger.warn({ err, channelId }, 'Failed to batch remove allowed users from room');
      return {
        ok: false,
        code: 'DISCORD_API_ERROR',
        message: 'Üyeler listeden silinirken bir hata oluştu.',
      };
    }

    const saved = await this.saveRoom(nextRoom);
    return { ok: true, room: saved, removedIds: Array.from(removedSet), disconnectedIds };
  }

  async banUser(
    guild: Guild,
    channelId: string,
    actorId: string,
    targetUserId: string,
  ): Promise<RoomActionResult> {
    if (targetUserId === actorId) {
      return {
        ok: false,
        code: 'CANNOT_TARGET_OWNER',
        message: 'Kendini odadan engelleyemezsin.',
      };
    }

    const resolved = await this.resolveAuthorizedVoiceChannel(guild, channelId, actorId, 'manager');
    if (!resolved.ok) return resolved;

    const { room, channel } = resolved.room;
    if (targetUserId === room.ownerId) {
      return {
        ok: false,
        code: 'CANNOT_TARGET_OWNER',
        message: 'Oda sahibini odadan engelleyemezsin.',
      };
    }

    if (!isRoomOwner(room, actorId) && isRoomModerator(room, targetUserId)) {
      return {
        ok: false,
        code: 'CANNOT_TARGET_MODERATOR',
        message: 'Diğer oda moderatörlerini yalnızca oda sahibi engelleyebilir.',
      };
    }

    const nextAllowed = room.allowedUserIds.filter((id) => id !== targetUserId);
    const nextModerators = room.moderatorUserIds.filter((id) => id !== targetUserId);
    const nextBanned = room.bannedUserIds.includes(targetUserId)
      ? room.bannedUserIds
      : [...room.bannedUserIds, targetUserId];

    const nextRoom: PrivateRoom = {
      ...room,
      allowedUserIds: nextAllowed,
      moderatorUserIds: nextModerators,
      bannedUserIds: nextBanned,
    };
    const roleLabel = isRoomOwner(room, actorId) ? 'Oda sahibi' : 'Oda moderatörü';

    try {
      await this.syncDiscordOverwrites(channel, nextRoom);
      const member = await guild.members.fetch(targetUserId).catch(() => null);
      if (member?.voice.channelId === channelId) {
        await member.voice.disconnect(`${roleLabel} (${actorId}) tarafından engellendi`);
      }
    } catch (err) {
      logger.warn({ err, channelId }, 'Failed to ban user from room');
      return {
        ok: false,
        code: 'DISCORD_API_ERROR',
        message: 'Kullanıcı engellenirken bir hata oluştu.',
      };
    }

    return { ok: true, room: await this.saveRoom(nextRoom) };
  }

  async unbanUser(
    guild: Guild,
    channelId: string,
    actorId: string,
    targetUserId: string,
  ): Promise<RoomActionResult> {
    const resolved = await this.resolveAuthorizedVoiceChannel(guild, channelId, actorId, 'manager');
    if (!resolved.ok) return resolved;

    const { room, channel } = resolved.room;
    const nextBanned = room.bannedUserIds.filter((id) => id !== targetUserId);
    const nextRoom: PrivateRoom = { ...room, bannedUserIds: nextBanned };

    try {
      await this.syncDiscordOverwrites(channel, nextRoom);
    } catch (err) {
      logger.warn({ err, channelId }, 'Failed to unban user from room');
      return {
        ok: false,
        code: 'DISCORD_API_ERROR',
        message: 'Kullanıcının engeli kaldırılamadı.',
      };
    }

    return { ok: true, room: await this.saveRoom(nextRoom) };
  }

  async addModerator(
    guild: Guild,
    channelId: string,
    actorId: string,
    targetUserId: string,
  ): Promise<RoomActionResult> {
    const resolved = await this.resolveAuthorizedVoiceChannel(guild, channelId, actorId, 'owner');
    if (!resolved.ok) return resolved;

    const { room, channel } = resolved.room;
    if (targetUserId === room.ownerId) {
      return {
        ok: false,
        code: 'CANNOT_TARGET_OWNER',
        message: 'Oda sahibi zaten tüm yetkilere sahip.',
      };
    }

    const targetMember = await guild.members.fetch(targetUserId).catch(() => null);
    if (!targetMember || targetMember.user.bot) {
      return {
        ok: false,
        code: 'TARGET_IS_BOT',
        message: 'Botlar veya sunucuda olmayan üyeler oda moderatörü yapılamaz.',
      };
    }

    if (room.moderatorUserIds.includes(targetUserId)) {
      return {
        ok: false,
        code: 'ALREADY_MODERATOR',
        message: `<@${targetUserId}> zaten bu odanın moderatörü.`,
      };
    }

    if (room.moderatorUserIds.length >= ECONOMY_CONFIG.privateRooms.maxModerators) {
      return {
        ok: false,
        code: 'MODERATOR_LIMIT_REACHED',
        message: `Bir odada en fazla **${ECONOMY_CONFIG.privateRooms.maxModerators}** moderatör bulunabilir.`,
      };
    }

    const nextRoom: PrivateRoom = {
      ...room,
      moderatorUserIds: [...room.moderatorUserIds, targetUserId],
      bannedUserIds: room.bannedUserIds.filter((id) => id !== targetUserId),
      allowedUserIds: room.allowedUserIds.filter((id) => id !== targetUserId),
    };

    try {
      await this.syncDiscordOverwrites(channel, nextRoom);
    } catch (err) {
      logger.warn({ err, channelId }, 'Failed to add room moderator');
      return {
        ok: false,
        code: 'DISCORD_API_ERROR',
        message: 'Moderatör eklenirken Discord izinleri güncellenemedi.',
      };
    }

    return { ok: true, room: await this.saveRoom(nextRoom) };
  }

  async removeModerator(
    guild: Guild,
    channelId: string,
    actorId: string,
    targetUserId: string,
  ): Promise<RoomActionResult> {
    const resolved = await this.resolveAuthorizedVoiceChannel(guild, channelId, actorId, 'owner');
    if (!resolved.ok) return resolved;

    const { room, channel } = resolved.room;
    if (!room.moderatorUserIds.includes(targetUserId)) {
      return {
        ok: false,
        code: 'NOT_MODERATOR',
        message: `<@${targetUserId}> bu odanın moderatörü değil.`,
      };
    }

    const nextRoom: PrivateRoom = {
      ...room,
      moderatorUserIds: room.moderatorUserIds.filter((id) => id !== targetUserId),
    };

    try {
      await this.syncDiscordOverwrites(channel, nextRoom);
    } catch (err) {
      logger.warn({ err, channelId }, 'Failed to remove room moderator');
      return {
        ok: false,
        code: 'DISCORD_API_ERROR',
        message: 'Moderatör çıkarılırken Discord izinleri güncellenemedi.',
      };
    }

    return { ok: true, room: await this.saveRoom(nextRoom) };
  }

  async transferOwnership(
    guild: Guild,
    channelId: string,
    actorId: string,
    newOwnerId: string,
  ): Promise<RoomActionResult> {
    if (newOwnerId === actorId) {
      return {
        ok: false,
        code: 'CANNOT_TARGET_OWNER',
        message: 'Oda zaten sana ait.',
      };
    }

    const targetUser = await guild.members.fetch(newOwnerId).catch(() => null);
    if (!targetUser || targetUser.user.bot) {
      return {
        ok: false,
        code: 'TARGET_IS_BOT',
        message: 'Oda sahipliği botlara veya sunucuda olmayan üyelere devredilemez.',
      };
    }

    const targetExisting = await this.getRoomByOwner(guild.id, newOwnerId);
    if (targetExisting) {
      return {
        ok: false,
        code: 'TARGET_ALREADY_HAS_ROOM',
        message: `<@${newOwnerId}> zaten başka bir özel odanın (<#${targetExisting.channelId}>) sahibi.`,
      };
    }

    const resolved = await this.resolveAuthorizedVoiceChannel(guild, channelId, actorId, 'owner');
    if (!resolved.ok) return resolved;

    const { room, channel } = resolved.room;
    const nextBanned = room.bannedUserIds.filter((id) => id !== newOwnerId);
    const nextModerators = room.moderatorUserIds.filter((id) => id !== newOwnerId);
    const nextAllowed = room.allowedUserIds.includes(actorId)
      ? room.allowedUserIds
      : [...room.allowedUserIds, actorId];

    const nextRoom: PrivateRoom = {
      ...room,
      ownerId: newOwnerId,
      bannedUserIds: nextBanned,
      moderatorUserIds: nextModerators,
      allowedUserIds: nextAllowed.filter((id) => id !== newOwnerId),
    };

    try {
      await this.syncDiscordOverwrites(channel, nextRoom);
    } catch (err) {
      logger.warn({ err, channelId }, 'Failed to transfer ownership');
      return {
        ok: false,
        code: 'DISCORD_API_ERROR',
        message: 'Oda sahipliği devredilirken bir hata oluştu.',
      };
    }

    return { ok: true, room: await this.saveRoom(nextRoom) };
  }

  async deleteRoom(
    guild: Guild,
    channelId: string,
    actorId: string,
  ): Promise<RoomActionResult<PrivateRoom>> {
    const resolved = await this.resolveAuthorizedVoiceChannel(guild, channelId, actorId, 'owner');
    if (!resolved.ok) return resolved;

    const { room, channel } = resolved.room;
    try {
      await channel.delete(`Oda sahibi (${actorId}) tarafından silindi`);
    } catch (err) {
      logger.warn({ err, channelId }, 'Failed to delete room voice channel');
      return {
        ok: false,
        code: 'DISCORD_API_ERROR',
        message: 'Ses kanalı silinirken bir hata oluştu.',
      };
    }

    await this.removeRoomRecord(channelId);
    return { ok: true, room };
  }

  async setExpiryForTest(
    guildId: string,
    ownerId: string,
    delayMs: number,
  ): Promise<PrivateRoom | null> {
    const room = await this.getRoomByOwner(guildId, ownerId);
    if (!room) return null;

    const updated = await this.saveRoom({ ...room, expiresAt: this.now() + delayMs });
    this.scheduleExpiryTimer(updated);
    return updated;
  }

  dispose(): void {
    if (this.warningSweepTimer) {
      clearInterval(this.warningSweepTimer);
      this.warningSweepTimer = null;
    }
    for (const timer of this.expiryTimers.values()) {
      clearTimeout(timer);
    }
    this.expiryTimers.clear();
  }
}
