import {
  PermissionFlagsBits,
  type Client,
  type Guild,
  type GuildTextBasedChannel,
  type PermissionOverwriteOptions,
} from 'discord.js';
import { ECONOMY_CONFIG } from '../config/economy.js';
import type { BotRepository } from '../db/repository.js';
import type { ChatPermKey, ShopCategory, ShopItem, UserPurchase } from '../db/types.js';
import { logger } from '../utils/logger.js';
import type { EngagementService } from './engagementService.js';

export type { ChatPermKey, ShopCategory, ShopItem, UserPurchase };

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_TIMEOUT_MS = 2_000_000_000;

export type PurchaseResult =
  | {
      ok: true;
      item: ShopItem;
      purchase: UserPurchase;
      extended: boolean;
      newBalance: number;
    }
  | {
      ok: false;
      message: string;
    };

function getPermGrantOptions(permKey: ChatPermKey): PermissionOverwriteOptions {
  if (permKey === 'attach_files') {
    return { AttachFiles: true, EmbedLinks: true };
  }
  return { UseExternalEmojis: true, UseExternalStickers: true };
}

function getPermRevokeOptions(permKey: ChatPermKey): PermissionOverwriteOptions {
  if (permKey === 'attach_files') {
    return { AttachFiles: null, EmbedLinks: null };
  }
  return { UseExternalEmojis: null, UseExternalStickers: null };
}

export class ShopService {
  private readonly repo: BotRepository;
  private readonly engagement: EngagementService;
  private readonly now: () => number;
  private readonly expiryTimers = new Map<string, ReturnType<typeof setTimeout>>();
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

  seedDefaultItems(items: ShopItem[]): Promise<void> {
    return this.repo.seedShopItems(items);
  }

  upsertItem(item: ShopItem): Promise<void> {
    return this.repo.upsertShopItem(item);
  }

  getItems(guildId: string, options?: { includeDisabled?: boolean }): Promise<ShopItem[]> {
    return this.repo.getShopItems(guildId, options?.includeDisabled ?? false);
  }

  getItem(guildId: string, itemKey: string): Promise<ShopItem | null> {
    return this.repo.getShopItem(guildId, itemKey);
  }

  async updateItem(
    guildId: string,
    itemKey: string,
    patch: { price?: number; durationDays?: number | null; enabled?: boolean },
  ): Promise<ShopItem | null> {
    const current = await this.getItem(guildId, itemKey);
    if (!current) return null;

    const updated: ShopItem = {
      ...current,
      price: patch.price ?? current.price,
      durationDays: patch.durationDays === undefined ? current.durationDays : patch.durationDays,
      enabled: patch.enabled ?? current.enabled,
    };
    await this.upsertItem(updated);
    return updated;
  }

  getActivePurchases(guildId: string, userId: string): Promise<UserPurchase[]> {
    return this.repo.getActivePurchases(guildId, userId);
  }

  getActivePurchaseByItem(
    guildId: string,
    userId: string,
    itemKey: string,
  ): Promise<UserPurchase | null> {
    return this.repo.getActivePurchaseByItem(guildId, userId, itemKey);
  }

  private async deactivatePurchase(id: string): Promise<void> {
    const timer = this.expiryTimers.get(id);
    if (timer) {
      clearTimeout(timer);
      this.expiryTimers.delete(id);
    }
    await this.repo.deactivatePurchase(id);
  }

  scheduleExpiryTimer(purchase: UserPurchase): void {
    if (purchase.expiresAt === null || !purchase.active) return;

    const existing = this.expiryTimers.get(purchase.id);
    if (existing) clearTimeout(existing);

    const remaining = purchase.expiresAt - this.now();
    const delay = Math.max(0, Math.min(remaining, MAX_TIMEOUT_MS));

    const timer = setTimeout(() => {
      this.expiryTimers.delete(purchase.id);
      void (async () => {
        const latest = await this.repo.getPurchaseById(purchase.id);
        if (!latest || !latest.active || latest.expiresAt === null) return;

        if (this.now() < latest.expiresAt) {
          this.scheduleExpiryTimer(latest);
          return;
        }

        await this.expirePurchase(latest.id);
      })();
    }, delay);
    timer.unref();

    this.expiryTimers.set(purchase.id, timer);
  }

  async expirePurchase(purchaseId: string): Promise<void> {
    const purchase = await this.repo.getPurchaseById(purchaseId);
    if (!purchase || !purchase.active) return;

    await this.deactivatePurchase(purchase.id);

    if (!this.client) return;
    try {
      const guild = await this.client.guilds.fetch(purchase.guildId).catch(() => null);
      if (!guild) return;

      if (
        (purchase.category === 'color' || purchase.category === 'special_role') &&
        purchase.roleId
      ) {
        const member = await guild.members.fetch(purchase.userId).catch(() => null);
        if (member && member.roles.cache.has(purchase.roleId)) {
          await member.roles.remove(purchase.roleId, 'Mağaza ürün süresi doldu');
        }
      } else if (purchase.category === 'chat_perm' && purchase.channelId && purchase.permKey) {
        const channel = (await guild.channels
          .fetch(purchase.channelId)
          .catch(() => null)) as GuildTextBasedChannel | null;
        if (channel && 'permissionOverwrites' in channel) {
          await channel.permissionOverwrites.edit(
            purchase.userId,
            getPermRevokeOptions(purchase.permKey),
            { reason: 'Mağaza sohbet yetkisi süresi doldu' },
          );
        }
      }
      logger.info(
        {
          purchaseId,
          guildId: purchase.guildId,
          userId: purchase.userId,
          itemKey: purchase.itemKey,
        },
        'Expired shop purchase revoked',
      );
    } catch (err) {
      logger.warn({ err, purchaseId }, 'Failed to revoke expired shop purchase on Discord');
    }
  }

  async syncPurchasesOnStartup(client: Client): Promise<void> {
    this.client = client;
    const activePurchases = await this.repo.getAllExpirableActivePurchases();

    let expiredCount = 0;
    let scheduledCount = 0;

    for (const purchase of activePurchases) {
      if (purchase.expiresAt !== null && this.now() >= purchase.expiresAt) {
        await this.expirePurchase(purchase.id);
        expiredCount += 1;
      } else {
        this.scheduleExpiryTimer(purchase);
        scheduledCount += 1;
      }
    }

    logger.info({ scheduledCount, expiredCount }, 'Synchronized shop purchases on startup');
  }

  async purchaseItem(params: {
    guild: Guild;
    userId: string;
    itemKey: string;
  }): Promise<PurchaseResult> {
    const { guild, userId, itemKey } = params;
    const item = await this.getItem(guild.id, itemKey);

    if (!item || !item.enabled) {
      return { ok: false, message: 'Bu ürün şu anda mağazada aktif değil.' };
    }

    const me = guild.members.me;
    if (!me) {
      return { ok: false, message: 'Bot sunucu yetki bilgisi alınamadı.' };
    }

    const existingPurchase = await this.getActivePurchaseByItem(guild.id, userId, item.itemKey);
    if (existingPurchase && existingPurchase.expiresAt === null) {
      return {
        ok: false,
        message: `**${item.emoji} ${item.name}** kalıcı ürününe zaten sahipsin!`,
      };
    }

    const settings = await this.engagement.getGuildSettings(guild.id);
    let targetChannelId: string | null = null;

    if (item.category === 'color' || item.category === 'special_role') {
      if (!me.permissions.has(PermissionFlagsBits.ManageRoles)) {
        return {
          ok: false,
          message: 'Botun bu rolü verebilmesi için **Rolleri Yönet** yetkisine ihtiyacı var.',
        };
      }
      if (!item.roleId) {
        return { ok: false, message: 'Bu ürün için Discord rolü tanımlanmamış.' };
      }
      const role = await guild.roles.fetch(item.roleId).catch(() => null);
      if (!role) {
        return { ok: false, message: 'Bu ürüne bağlı rol sunucuda bulunamadı veya silinmiş.' };
      }
      if (me.roles.highest.position <= role.position) {
        return {
          ok: false,
          message: `Bot rolü **${role.name}** rolünün altında olduğu için bu rolü veremiyor.`,
        };
      }
    } else if (item.category === 'chat_perm') {
      if (!settings.mainChatChannelId) {
        return {
          ok: false,
          message:
            'Ana sohbet kanalı henüz ayarlanmamış. Bir yönetici `/magaza-ayar sohbet-kanali` ile seçmelidir.',
        };
      }
      targetChannelId = settings.mainChatChannelId;
      const channel = await guild.channels.fetch(targetChannelId).catch(() => null);
      if (!channel || !channel.isTextBased() || !('permissionOverwrites' in channel)) {
        return {
          ok: false,
          message: 'Ayarlı ana sohbet kanalı bulunamadı veya izin düzenlemeyi desteklemiyor.',
        };
      }
      const perms = channel.permissionsFor(me);
      if (
        !perms.has(PermissionFlagsBits.ManageRoles) ||
        !perms.has(PermissionFlagsBits.ViewChannel)
      ) {
        return {
          ok: false,
          message:
            'Botun ana sohbet kanalında **Kanalları Görüntüle** ve **Rolleri/İzinleri Yönet** yetkisi eksik.',
        };
      }
    }

    const spend = await this.engagement.spendVisoPoints(
      guild.id,
      userId,
      item.price,
      `shop_purchase:${item.name}`,
    );
    if (!spend.ok) {
      return {
        ok: false,
        message: `**${item.emoji} ${item.name}** için **${item.price} ${ECONOMY_CONFIG.currencyName}** gerekiyor. Mevcut bakiyen: **${spend.currentBalance} ${ECONOMY_CONFIG.currencyName}**.`,
      };
    }

    try {
      if ((item.category === 'color' || item.category === 'special_role') && item.roleId) {
        const member = await guild.members.fetch(userId);
        if (item.category === 'color') {
          const activeColors = (await this.getActivePurchases(guild.id, userId)).filter(
            (p) => p.category === 'color' && p.itemKey !== item.itemKey,
          );
          for (const oldColor of activeColors) {
            if (oldColor.roleId && member.roles.cache.has(oldColor.roleId)) {
              await member.roles.remove(oldColor.roleId, 'Yeni mağaza renk rolü seçildi');
            }
            await this.deactivatePurchase(oldColor.id);
          }
        }
        await member.roles.add(item.roleId, `Mağaza satın alımı: ${item.name}`);
      } else if (item.category === 'chat_perm' && targetChannelId && item.permKey) {
        const channel = await guild.channels.fetch(targetChannelId);
        if (!channel || !('permissionOverwrites' in channel)) {
          throw new Error('Ana sohbet kanalı izin düzenlemeyi desteklemiyor.');
        }
        await channel.permissionOverwrites.edit(userId, getPermGrantOptions(item.permKey), {
          reason: `Mağaza satın alımı: ${item.name}`,
        });
      }
    } catch (err) {
      logger.error(
        { err, guildId: guild.id, userId, itemKey },
        'Failed applying shop purchase on Discord',
      );
      await this.engagement.refundVisoPoints(
        guild.id,
        userId,
        item.price,
        `shop_refund:${item.name}`,
      );
      return {
        ok: false,
        message:
          'Discord üzerinde rol/yetki tanımlanırken bir hata oluştu; VisoPuan bakiyen iade edildi.',
      };
    }

    const nowMs = this.now();
    let purchase: UserPurchase;
    let extended = false;

    if (existingPurchase && item.durationDays !== null) {
      const baseMs = Math.max(nowMs, existingPurchase.expiresAt ?? nowMs);
      const nextExpiresAt = baseMs + item.durationDays * DAY_MS;
      await this.repo.extendPurchase(existingPurchase.id, nextExpiresAt);
      purchase = { ...existingPurchase, expiresAt: nextExpiresAt };
      extended = true;
    } else {
      const expiresAt = item.durationDays !== null ? nowMs + item.durationDays * DAY_MS : null;
      purchase = await this.repo.createPurchase({
        guildId: guild.id,
        userId,
        itemKey: item.itemKey,
        category: item.category,
        roleId: item.roleId,
        channelId: targetChannelId,
        permKey: item.permKey,
        expiresAt,
        active: true,
        createdAt: nowMs,
      });
    }

    this.scheduleExpiryTimer(purchase);

    return {
      ok: true,
      item,
      purchase,
      extended,
      newBalance: spend.newBalance,
    };
  }

  async removeActiveColorRole(
    guild: Guild,
    userId: string,
  ): Promise<{ ok: boolean; message: string }> {
    const activeColors = (await this.getActivePurchases(guild.id, userId)).filter(
      (p) => p.category === 'color',
    );
    if (activeColors.length === 0) {
      return { ok: false, message: 'Üzerinde mağazadan alınmış aktif bir renk rolü bulunmuyor.' };
    }

    try {
      const member = await guild.members.fetch(userId);
      for (const purchase of activeColors) {
        if (purchase.roleId && member.roles.cache.has(purchase.roleId)) {
          await member.roles.remove(purchase.roleId, 'Kullanıcı renk rolünü çıkardı');
        }
        await this.deactivatePurchase(purchase.id);
      }
    } catch (err) {
      logger.warn({ err, userId }, 'Failed to remove active color role');
      return { ok: false, message: 'Renk rolü çıkarılırken bir hata oluştu.' };
    }

    return { ok: true, message: 'Aktif renk rolün başarıyla çıkarıldı.' };
  }

  dispose(): void {
    for (const timer of this.expiryTimers.values()) {
      clearTimeout(timer);
    }
    this.expiryTimers.clear();
  }
}
