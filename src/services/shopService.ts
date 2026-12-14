import {
  PermissionFlagsBits,
  type Client,
  type Guild,
  type GuildTextBasedChannel,
  type PermissionOverwriteOptions,
  type Role,
  type RoleCreateOptions,
  type RoleEditOptions,
} from 'discord.js';
import type { VisoClient } from '../client/VisoClient.js';
import { ECONOMY_CONFIG } from '../config/economy.js';
import { CUSTOM_ROLE_ITEM_KEY, KNOWN_GUILD_DEFAULTS } from '../config/shopCatalog.js';
import type { BotRepository } from '../db/repository.js';
import type {
  ChatPermKey,
  GuildSettings,
  ShopCategory,
  ShopItem,
  UserPurchase,
} from '../db/types.js';
import { dispatchAuditLog } from '../utils/auditLog.js';
import { logger } from '../utils/logger.js';
import { syncPublicShopMessage } from '../utils/shopShowcase.js';
import { buildInfoCard, UI_COLORS, v2Payload } from '../utils/ui.js';
import type { EngagementService } from './engagementService.js';

export type { ChatPermKey, ShopCategory, ShopItem, UserPurchase };

const DAY_MS = 24 * 60 * 60 * 1000;
const WARNING_WINDOW_MS = 24 * 60 * 60 * 1000;
const MAINTENANCE_INTERVAL_MS = 15 * 60 * 1000;
const MAX_TIMEOUT_MS = 2_000_000_000;
const HEX_COLOR_RE = /^#?([0-9a-fA-F]{6})$/;

export interface ActiveShopDiscount {
  percent: number;
  category: 'all' | ShopCategory;
  endsAt: number | null;
}

export function getActiveShopDiscount(
  settings: Pick<
    GuildSettings,
    'shopDiscountPercent' | 'shopDiscountCategory' | 'shopDiscountEndsAt'
  >,
  nowMs = Date.now(),
): ActiveShopDiscount | null {
  if (settings.shopDiscountPercent <= 0) return null;
  if (settings.shopDiscountEndsAt !== null && settings.shopDiscountEndsAt <= nowMs) return null;
  return {
    percent: Math.min(80, Math.max(1, settings.shopDiscountPercent)),
    category: settings.shopDiscountCategory ?? 'all',
    endsAt: settings.shopDiscountEndsAt,
  };
}

export function getEffectiveShopPrice(
  item: Pick<ShopItem, 'price' | 'category'>,
  settings: Pick<
    GuildSettings,
    'shopDiscountPercent' | 'shopDiscountCategory' | 'shopDiscountEndsAt'
  >,
  nowMs = Date.now(),
): { finalPrice: number; originalPrice: number; discountPercent: number } {
  const discount = getActiveShopDiscount(settings, nowMs);
  if (!discount || (discount.category !== 'all' && discount.category !== item.category)) {
    return { finalPrice: item.price, originalPrice: item.price, discountPercent: 0 };
  }
  const finalPrice = Math.max(1, Math.round((item.price * (100 - discount.percent)) / 100));
  return { finalPrice, originalPrice: item.price, discountPercent: discount.percent };
}

export function parseHexColor(input: string): `#${string}` | null {
  const match = HEX_COLOR_RE.exec(input.trim());
  if (!match?.[1]) return null;
  return `#${match[1].toUpperCase()}`;
}

export async function downloadRoleIconBuffer(
  url: string,
): Promise<{ ok: true; buffer: Buffer } | { ok: false; message: string }> {
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return { ok: false, message: 'Geçersiz ikon URL adresi.' };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, message: 'İkon bağlantısı `https://` ile başlamalıdır.' };
  }

  try {
    const response = await fetch(parsed.toString(), { signal: AbortSignal.timeout(10_000) });
    if (!response.ok) {
      return { ok: false, message: `İkon indirilemedi (HTTP ${response.status}).` };
    }
    const contentType = response.headers.get('content-type')?.toLowerCase() ?? '';
    const pathLower = parsed.pathname.toLowerCase();
    const isPngOrJpg =
      contentType.startsWith('image/png') ||
      contentType.startsWith('image/jpeg') ||
      contentType.startsWith('image/jpg') ||
      /\.(png|jpe?g)$/.test(pathLower);

    if (!isPngOrJpg) {
      return {
        ok: false,
        message: 'Discord rol ikonları yalnızca **PNG veya JPG** formatını destekler.',
      };
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.byteLength === 0 || buffer.byteLength > ECONOMY_CONFIG.shop.maxRoleIconBytes) {
      return {
        ok: false,
        message: 'Discord rol ikonu en fazla **256 KB** boyutunda olabilir.',
      };
    }

    return { ok: true, buffer };
  } catch {
    return { ok: false, message: 'İkon görseli indirilirken bir hata oluştu.' };
  }
}

export type CustomRoleOutcome =
  | {
      ok: true;
      roleId: string;
      roleName: string;
      purchase: UserPurchase;
      extended: boolean;
      newBalance: number;
      paidPrice: number;
      warnings: string[];
    }
  | {
      ok: false;
      message: string;
    };

export type CustomRoleEditOutcome =
  | {
      ok: true;
      roleId: string;
      roleName: string;
      warnings: string[];
    }
  | {
      ok: false;
      message: string;
    };

export type PurchaseResult =
  | {
      ok: true;
      item: ShopItem;
      purchase: UserPurchase;
      extended: boolean;
      newBalance: number;
      paidPrice: number;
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
  private maintenanceTimer: ReturnType<typeof setInterval> | null = null;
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

  /**
   * Migrates existing color role items that still carry the legacy default price (25 VP)
   * to the updated default color price without overwriting custom admin-set prices.
   */
  async migrateDefaultColorPrices(
    guildId: string,
    legacyPrice = 25,
    targetPrice = ECONOMY_CONFIG.shop.defaultColorPrice,
  ): Promise<number> {
    if (legacyPrice === targetPrice) return 0;
    const items = await this.getItems(guildId, { includeDisabled: true });
    let updatedCount = 0;

    for (const item of items) {
      if (item.category === 'color' && item.price === legacyPrice) {
        await this.upsertItem({ ...item, price: targetPrice });
        updatedCount += 1;
      }
    }

    if (updatedCount > 0) {
      logger.info(
        { guildId, updatedCount, legacyPrice, targetPrice },
        'Migrated legacy color role prices to new default',
      );
    }

    return updatedCount;
  }

  /**
   * Migrates legacy default shop prices for Visored Star (150/permanent -> 1000/30d)
   * and main chat permissions (40 -> 120, 35 -> 100) for balanced monthly economy.
   */
  async migrateBalancedEconomyPrices(guildId: string): Promise<number> {
    let updatedCount = 0;

    const star = await this.getItem(guildId, 'role_visored_star');
    if (star && star.price === 150 && star.durationDays === null) {
      await this.upsertItem({
        ...star,
        price: ECONOMY_CONFIG.shop.defaultSpecialRolePrice,
        durationDays: ECONOMY_CONFIG.shop.defaultSpecialRoleDurationDays,
        description:
          'Sunucunun prestijli aylık VIP üye rolü (30 gün) — Kişisel Özel Rol açma kilidini açar!',
      });
      updatedCount += 1;
    }

    const attach = await this.getItem(guildId, 'perm_attach_files');
    if (attach && attach.price === 40) {
      await this.upsertItem({
        ...attach,
        price: ECONOMY_CONFIG.shop.defaultAttachFilesPrice,
      });
      updatedCount += 1;
    }

    const stickers = await this.getItem(guildId, 'perm_external_stickers');
    if (stickers && stickers.price === 35) {
      await this.upsertItem({
        ...stickers,
        price: ECONOMY_CONFIG.shop.defaultExternalStickersPrice,
      });
      updatedCount += 1;
    }

    if (updatedCount > 0) {
      logger.info({ guildId, updatedCount }, 'Migrated shop items to balanced monthly economy');
    }
    return updatedCount;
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

  async togglePurchaseAutoRenew(
    guildId: string,
    userId: string,
    purchaseId: string,
  ): Promise<{ ok: boolean; autoRenew?: boolean; message: string }> {
    const purchase = await this.repo.getPurchaseById(purchaseId);
    if (
      !purchase ||
      !purchase.active ||
      purchase.guildId !== guildId ||
      purchase.userId !== userId
    ) {
      return { ok: false, message: 'Bu aktif ürün kaydı bulunamadı.' };
    }
    if (purchase.expiresAt === null) {
      return { ok: false, message: 'Kalıcı ürünlerde otomatik yenilemeye gerek yok.' };
    }

    const next = !purchase.autoRenew;
    await this.repo.updatePurchaseMeta(purchase.id, { autoRenew: next });
    const item = await this.getItem(guildId, purchase.itemKey);
    const label = item ? `${item.emoji} **${item.name}**` : `\`${purchase.itemKey}\``;
    return {
      ok: true,
      autoRenew: next,
      message: next
        ? `${label} için **🔄 Otomatik Yenileme** açıldı! Süre dolduğunda bakiyen yeterliyse otomatik uzatılacak.`
        : `${label} için **Otomatik Yenileme** kapatıldı.`,
    };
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

    // Attempt Auto-Renew before expiring (#12)
    if (purchase.autoRenew && this.client) {
      const guild = await this.client.guilds.fetch(purchase.guildId).catch(() => null);
      if (guild) {
        const renewRes =
          purchase.category === 'custom_role'
            ? await this.createOrExtendCustomRole({ guild, userId: purchase.userId })
            : await this.purchaseItem({
                guild,
                userId: purchase.userId,
                itemKey: purchase.itemKey,
              });

        if (renewRes.ok) {
          const item = await this.getItem(purchase.guildId, purchase.itemKey);
          const itemLabel = item ? `${item.emoji} **${item.name}**` : `\`${purchase.itemKey}\``;
          const nextExpiry = renewRes.purchase.expiresAt
            ? `<t:${Math.floor(renewRes.purchase.expiresAt / 1000)}:R>`
            : '**Kalıcı**';

          const user = await this.client.users.fetch(purchase.userId).catch(() => null);
          if (user) {
            await user
              .send(
                v2Payload(
                  buildInfoCard({
                    title: '🔄 Otomatik Yenileme Başarılı!',
                    description: [
                      `**${guild.name}** sunucusundaki ${itemLabel} ürünün otomatik olarak yenilendi!`,
                      `> 💎 **Harcanan:** \`${renewRes.paidPrice} ${ECONOMY_CONFIG.currencyName}\`  •  **Kalan Bakiye:** \`${renewRes.newBalance} ${ECONOMY_CONFIG.currencyName}\``,
                      `> ⏳ **Yeni Bitiş:** ${nextExpiry}`,
                    ].join('\n'),
                    color: UI_COLORS.emerald,
                  }),
                ),
              )
              .catch(() => {});
          }

          await dispatchAuditLog(this.client as VisoClient, purchase.guildId, {
            title: '🔄 Mağaza Otomatik Yenileme',
            description: `<@${purchase.userId}> üyesinin ${itemLabel} ürünü \`${renewRes.paidPrice} ${ECONOMY_CONFIG.currencyName}\` karşılığında otomatik yenilendi.`,
            color: UI_COLORS.cyan,
          });
          return;
        }

        await this.repo.updatePurchaseMeta(purchase.id, { autoRenew: false });
        const user = await this.client.users.fetch(purchase.userId).catch(() => null);
        if (user) {
          const item = await this.getItem(purchase.guildId, purchase.itemKey);
          const itemLabel = item ? `${item.emoji} **${item.name}**` : `\`${purchase.itemKey}\``;
          await user
            .send(
              v2Payload(
                buildInfoCard({
                  title: '⚠️ Otomatik Yenileme Yapılamadı',
                  description: [
                    `**${guild.name}** sunucusundaki ${itemLabel} ürününün süresi doldu ve otomatik yenilenemedi:`,
                    `> ${renewRes.message}`,
                  ].join('\n'),
                  color: UI_COLORS.amber,
                }),
              ),
            )
            .catch(() => {});
        }
      }
    }

    await this.deactivatePurchase(purchase.id);

    if (!this.client) return;
    try {
      const guild = await this.client.guilds.fetch(purchase.guildId).catch(() => null);
      if (!guild) return;

      if (purchase.category === 'custom_role' && purchase.roleId) {
        const customRole = await guild.roles.fetch(purchase.roleId).catch(() => null);
        if (customRole) {
          await customRole.delete('Kişisel özel rol süresi doldu').catch((err: unknown) => {
            logger.warn({ err, roleId: purchase.roleId }, 'Failed deleting expired custom role');
          });
        }
      } else if (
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

  async runMaintenanceSweep(): Promise<void> {
    if (!this.client) return;
    const nowMs = this.now();

    // 1. 24-hour expiry DM warning (#11)
    try {
      const purchases = await this.repo.getAllExpirableActivePurchases();
      for (const purchase of purchases) {
        if (
          purchase.expiresAt === null ||
          purchase.expiryWarnedAt !== null ||
          purchase.expiresAt <= nowMs ||
          purchase.expiresAt - nowMs > WARNING_WINDOW_MS
        ) {
          continue;
        }

        await this.repo.updatePurchaseMeta(purchase.id, { expiryWarnedAt: nowMs });
        const [guild, user, item] = await Promise.all([
          this.client.guilds.fetch(purchase.guildId).catch(() => null),
          this.client.users.fetch(purchase.userId).catch(() => null),
          this.getItem(purchase.guildId, purchase.itemKey),
        ]);
        if (!user) continue;

        const itemLabel = item ? `${item.emoji} **${item.name}**` : `\`${purchase.itemKey}\``;
        const expiresUnix = Math.floor(purchase.expiresAt / 1000);
        const autoNote = purchase.autoRenew
          ? '> 🔄 **Otomatik Yenileme:** ✅ Açık (bakiyen yeterliyse süre dolunca otomatik yenilenir)'
          : '> 💡 Süreyi uzatmak için sunucuda `/mağaza` veya `#mağaza` üzerinden tekrar satın alabilir, ya da **Envanterim** sekmesinden Oto-Yenile açabilirsin.';

        await user
          .send(
            v2Payload(
              buildInfoCard({
                title: '⏳ Mağaza Ürünü Süre Uyarısı',
                description: [
                  `**${guild?.name ?? 'Sunucu'}** içindeki ${itemLabel} ürününün süresi <t:${expiresUnix}:R> doluyor!`,
                  autoNote,
                ].join('\n'),
                color: UI_COLORS.amber,
              }),
            ),
          )
          .catch(() => {});
      }
    } catch (err) {
      logger.debug({ err }, 'Error running shop 24h expiry warning sweep');
    }

    // 2. Expire ended shop discount campaigns (#13)
    try {
      const allSettings = await this.engagement.getAllGuildSettings();
      for (const settings of allSettings) {
        if (
          settings.shopDiscountPercent > 0 &&
          settings.shopDiscountEndsAt !== null &&
          settings.shopDiscountEndsAt <= nowMs
        ) {
          await this.engagement.updateGuildSettings(settings.guildId, {
            shopDiscountPercent: 0,
            shopDiscountCategory: null,
            shopDiscountEndsAt: null,
          });
          await syncPublicShopMessage(this.client as VisoClient, settings.guildId).catch(() => {});
          await dispatchAuditLog(this.client as VisoClient, settings.guildId, {
            title: '🏷️ Mağaza İndirim Kampanyası Sona Erdi',
            description: `%${settings.shopDiscountPercent} indirim kampanyasının süresi doldu ve mağaza fiyatları normale döndü.`,
            color: UI_COLORS.amber,
          });
        }
      }
    } catch (err) {
      logger.debug({ err }, 'Error sweeping expired shop discounts');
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

    if (this.maintenanceTimer) clearInterval(this.maintenanceTimer);
    this.maintenanceTimer = setInterval(() => {
      void this.runMaintenanceSweep();
    }, MAINTENANCE_INTERVAL_MS);
    this.maintenanceTimer.unref();
    void this.runMaintenanceSweep();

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
            'Ana sohbet kanalı henüz ayarlanmamış. Bir yönetici `/mağaza-ayar sohbet-kanalı` ile seçmelidir.',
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

    const { finalPrice } = getEffectiveShopPrice(item, settings, this.now());
    const spend = await this.engagement.spendVisoPoints(
      guild.id,
      userId,
      finalPrice,
      `shop_purchase:${item.name}`,
    );
    if (!spend.ok) {
      return {
        ok: false,
        message: `**${item.emoji} ${item.name}** için **${finalPrice} ${ECONOMY_CONFIG.currencyName}** gerekiyor. Mevcut bakiyen: **${spend.currentBalance} ${ECONOMY_CONFIG.currencyName}**.`,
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
        finalPrice,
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
      purchase = { ...existingPurchase, expiresAt: nextExpiresAt, expiryWarnedAt: null };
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
        autoRenew: false,
        expiryWarnedAt: null,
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
      paidPrice: finalPrice,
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

  async resolveVisoredStarRoleId(guildId: string): Promise<string | null> {
    const item = await this.getItem(guildId, 'role_visored_star');
    if (item?.roleId) return item.roleId;
    if (guildId === KNOWN_GUILD_DEFAULTS.guildId) {
      return KNOWN_GUILD_DEFAULTS.visoredStarRoleId;
    }
    return null;
  }

  async checkVisoredStarEligibility(
    guild: Guild,
    userId: string,
  ): Promise<{ ok: true; starRoleId: string } | { ok: false; message: string }> {
    const starRoleId = await this.resolveVisoredStarRoleId(guild.id);
    if (!starRoleId) {
      return {
        ok: false,
        message: 'Bu sunucuda **Visored Star** rolü henüz mağazada tanımlanmamış.',
      };
    }

    const member = await guild.members.fetch(userId).catch(() => null);
    if (!member || !member.roles.cache.has(starRoleId)) {
      return {
        ok: false,
        message: `Bu özellik yalnızca <@&${starRoleId}> (**Visored Star**) rolüne sahip üyelere özeldir! Önce mağazadan Visored Star almalısın.`,
      };
    }

    return { ok: true, starRoleId };
  }

  private async createRoleWithFallbacks(
    guild: Guild,
    params: {
      name: string;
      primaryColor: `#${string}`;
      secondaryColor?: `#${string}` | null;
      iconBuffer?: Buffer | null;
      unicodeEmoji?: string | null;
      reason: string;
    },
  ): Promise<{ role: Role; warnings: string[] }> {
    const warnings: string[] = [];
    let useGradient = Boolean(params.secondaryColor);
    let useIcon = Boolean(params.iconBuffer || params.unicodeEmoji);

    const buildOpts = (): RoleCreateOptions => ({
      name: params.name,
      colors:
        useGradient && params.secondaryColor
          ? { primaryColor: params.primaryColor, secondaryColor: params.secondaryColor }
          : { primaryColor: params.primaryColor },
      permissions: [],
      mentionable: false,
      ...(useIcon && params.iconBuffer ? { icon: params.iconBuffer } : {}),
      ...(useIcon && !params.iconBuffer && params.unicodeEmoji
        ? { unicodeEmoji: params.unicodeEmoji }
        : {}),
      reason: params.reason,
    });

    try {
      const role = await guild.roles.create(buildOpts());
      return { role, warnings };
    } catch (firstErr) {
      if (useGradient) {
        useGradient = false;
        try {
          const role = await guild.roles.create(buildOpts());
          warnings.push(
            'Sunucuda Gradyan Rol (Enhanced Role Styles) özelliği aktif olmadığı için rol düz ana renkle oluşturuldu.',
          );
          return { role, warnings };
        } catch {
          // Continue to icon fallback
        }
      }

      if (useIcon) {
        useIcon = false;
        const retryWithGradient = Boolean(params.secondaryColor);
        if (retryWithGradient) {
          useGradient = true;
          try {
            const role = await guild.roles.create(buildOpts());
            warnings.push(
              'Sunucuda Rol İkonu (Boost Seviye 2+) özelliği aktif olmadığı veya ikon kabul edilmediği için ikon eklenemedi.',
            );
            return { role, warnings };
          } catch {
            useGradient = false;
          }
        }

        const role = await guild.roles.create(buildOpts());
        if (params.secondaryColor) {
          warnings.push(
            'Sunucuda Gradyan Rol özelliği aktif olmadığı için düz ana renk uygulandı.',
          );
        }
        warnings.push(
          'Sunucuda Rol İkonu (Boost Seviye 2+) özelliği aktif olmadığı veya ikon geçersiz olduğu için ikon eklenemedi.',
        );
        return { role, warnings };
      }

      throw firstErr;
    }
  }

  private async editRoleWithFallbacks(
    role: Role,
    params: {
      name?: string;
      primaryColor?: `#${string}`;
      secondaryColor?: `#${string}` | null;
      clearGradient?: boolean;
      iconBuffer?: Buffer | null;
      unicodeEmoji?: string | null;
      clearIcon?: boolean;
      reason: string;
    },
  ): Promise<{ role: Role; warnings: string[] }> {
    const warnings: string[] = [];
    const currentPrimary: `#${string}` = `#${role.colors.primaryColor.toString(16).padStart(6, '0').toUpperCase()}`;
    const resolvedPrimary = params.primaryColor ?? currentPrimary;
    const requestedSecondary: `#${string}` | null = params.clearGradient
      ? null
      : params.secondaryColor !== undefined
        ? params.secondaryColor
        : role.colors.secondaryColor !== null
          ? `#${role.colors.secondaryColor.toString(16).padStart(6, '0').toUpperCase()}`
          : null;

    let applyGradient = requestedSecondary !== null;
    let applyIcon = Boolean(params.iconBuffer || params.unicodeEmoji);

    const buildOpts = (): RoleEditOptions => {
      const opts: RoleEditOptions = { reason: params.reason };
      if (params.name) opts.name = params.name;
      if (
        params.primaryColor !== undefined ||
        params.secondaryColor !== undefined ||
        params.clearGradient
      ) {
        opts.colors =
          applyGradient && requestedSecondary
            ? { primaryColor: resolvedPrimary, secondaryColor: requestedSecondary }
            : { primaryColor: resolvedPrimary, secondaryColor: null };
      }
      if (params.clearIcon) {
        opts.icon = null;
        opts.unicodeEmoji = null;
      } else if (applyIcon && params.iconBuffer) {
        opts.icon = params.iconBuffer;
        opts.unicodeEmoji = null;
      } else if (applyIcon && params.unicodeEmoji) {
        opts.unicodeEmoji = params.unicodeEmoji;
        opts.icon = null;
      }
      return opts;
    };

    try {
      const updated = await role.edit(buildOpts());
      return { role: updated, warnings };
    } catch (firstErr) {
      if (applyGradient) {
        applyGradient = false;
        try {
          const updated = await role.edit(buildOpts());
          warnings.push(
            'Sunucuda Gradyan Rol (Enhanced Role Styles) özelliği aktif olmadığı için düz ana renk uygulandı.',
          );
          return { role: updated, warnings };
        } catch {
          // Continue to icon fallback
        }
      }

      if (applyIcon) {
        applyIcon = false;
        if (requestedSecondary !== null) {
          applyGradient = true;
          try {
            const updated = await role.edit(buildOpts());
            warnings.push(
              'Sunucuda Rol İkonu (Boost Seviye 2+) özelliği aktif olmadığı veya ikon kabul edilmediği için ikon değiştirilemedi.',
            );
            return { role: updated, warnings };
          } catch {
            applyGradient = false;
          }
        }

        const updated = await role.edit(buildOpts());
        if (requestedSecondary !== null) {
          warnings.push(
            'Sunucuda Gradyan Rol özelliği aktif olmadığı için düz ana renk uygulandı.',
          );
        }
        warnings.push(
          'Sunucuda Rol İkonu (Boost Seviye 2+) özelliği aktif olmadığı veya ikon geçersiz olduğu için ikon değiştirilemedi.',
        );
        return { role: updated, warnings };
      }

      throw firstErr;
    }
  }

  async createOrExtendCustomRole(params: {
    guild: Guild;
    userId: string;
    name?: string;
    primaryColor?: `#${string}`;
    secondaryColor?: `#${string}` | null;
    iconBuffer?: Buffer | null;
    unicodeEmoji?: string | null;
  }): Promise<CustomRoleOutcome> {
    const { guild, userId } = params;
    const item = await this.getItem(guild.id, CUSTOM_ROLE_ITEM_KEY);
    if (!item || !item.enabled) {
      return { ok: false, message: 'Kişisel Özel Rol ürünü şu anda mağazada aktif değil.' };
    }

    const me = guild.members.me;
    if (!me || !me.permissions.has(PermissionFlagsBits.ManageRoles)) {
      return {
        ok: false,
        message: 'Botun özel rol oluşturabilmesi için **Rolleri Yönet** yetkisine ihtiyacı var.',
      };
    }

    const eligibility = await this.checkVisoredStarEligibility(guild, userId);
    if (!eligibility.ok) {
      return eligibility;
    }

    const existingPurchase = await this.getActivePurchaseByItem(
      guild.id,
      userId,
      CUSTOM_ROLE_ITEM_KEY,
    );
    const existingRole = existingPurchase?.roleId
      ? await guild.roles.fetch(existingPurchase.roleId).catch(() => null)
      : null;

    const settings = await this.engagement.getGuildSettings(guild.id);
    const { finalPrice } = getEffectiveShopPrice(item, settings, this.now());

    if (existingPurchase && existingRole) {
      if (item.durationDays === null) {
        return {
          ok: false,
          message: `Zaten kalıcı bir kişisel özel rolün var (<@&${existingRole.id}>). Düzenlemek için \`/özel-rol düzenle\` kullanabilirsin.`,
        };
      }

      const spend = await this.engagement.spendVisoPoints(
        guild.id,
        userId,
        finalPrice,
        `shop_purchase:${item.name}`,
      );
      if (!spend.ok) {
        return {
          ok: false,
          message: `Süreyi uzatmak için **${finalPrice} ${ECONOMY_CONFIG.currencyName}** gerekiyor. Bakiyen: **${spend.currentBalance} ${ECONOMY_CONFIG.currencyName}**.`,
        };
      }

      const nowMs = this.now();
      const baseMs = Math.max(nowMs, existingPurchase.expiresAt ?? nowMs);
      const nextExpiresAt = baseMs + item.durationDays * DAY_MS;
      await this.repo.extendPurchase(existingPurchase.id, nextExpiresAt);
      const updatedPurchase: UserPurchase = {
        ...existingPurchase,
        expiresAt: nextExpiresAt,
        expiryWarnedAt: null,
      };
      this.scheduleExpiryTimer(updatedPurchase);

      return {
        ok: true,
        roleId: existingRole.id,
        roleName: existingRole.name,
        purchase: updatedPurchase,
        extended: true,
        newBalance: spend.newBalance,
        paidPrice: finalPrice,
        warnings: [],
      };
    }

    if (existingPurchase && !existingRole) {
      await this.deactivatePurchase(existingPurchase.id);
    }

    const trimmedName = params.name?.trim();
    if (!trimmedName || trimmedName.length > 50) {
      return { ok: false, message: 'Rol adı 1 ile 50 karakter arasında olmalıdır.' };
    }
    if (!params.primaryColor) {
      return { ok: false, message: 'Geçerli bir ana renk hex kodu (örn. `#FF2E93`) girmelisin.' };
    }

    const spend = await this.engagement.spendVisoPoints(
      guild.id,
      userId,
      finalPrice,
      `shop_purchase:${item.name}`,
    );
    if (!spend.ok) {
      return {
        ok: false,
        message: `**${item.emoji} ${item.name}** için **${finalPrice} ${ECONOMY_CONFIG.currencyName}** gerekiyor. Mevcut bakiyen: **${spend.currentBalance} ${ECONOMY_CONFIG.currencyName}**.`,
      };
    }

    let createdRole: Role;
    let warnings: string[];

    try {
      const res = await this.createRoleWithFallbacks(guild, {
        name: trimmedName,
        primaryColor: params.primaryColor,
        secondaryColor: params.secondaryColor ?? null,
        iconBuffer: params.iconBuffer ?? null,
        unicodeEmoji: params.unicodeEmoji ?? null,
        reason: `Visored Star kişisel özel rol: ${userId}`,
      });
      createdRole = res.role;
      warnings = res.warnings;

      // Position above Visored Star so the custom color/gradient & icon show on the member's name
      const starRole = await guild.roles.fetch(eligibility.starRoleId).catch(() => null);
      if (starRole && me.roles.highest.position > starRole.position + 1) {
        await createdRole.setPosition(starRole.position + 1).catch(() => {});
      }

      const member = await guild.members.fetch(userId);
      await member.roles.add(createdRole.id, 'Mağaza kişisel özel rol oluşturma');
    } catch (err) {
      logger.error({ err, guildId: guild.id, userId }, 'Failed creating custom role on Discord');
      await this.engagement.refundVisoPoints(
        guild.id,
        userId,
        finalPrice,
        `shop_refund:${item.name}`,
      );
      return {
        ok: false,
        message:
          'Özel rol Discord üzerinde oluşturulurken bir hata oluştu; VisoPuan bakiyen iade edildi.',
      };
    }

    const nowMs = this.now();
    const expiresAt = item.durationDays !== null ? nowMs + item.durationDays * DAY_MS : null;
    const purchase = await this.repo.createPurchase({
      guildId: guild.id,
      userId,
      itemKey: item.itemKey,
      category: 'custom_role',
      roleId: createdRole.id,
      channelId: null,
      permKey: null,
      expiresAt,
      active: true,
      autoRenew: false,
      expiryWarnedAt: null,
      createdAt: nowMs,
    });
    this.scheduleExpiryTimer(purchase);

    return {
      ok: true,
      roleId: createdRole.id,
      roleName: createdRole.name,
      purchase,
      extended: false,
      newBalance: spend.newBalance,
      paidPrice: finalPrice,
      warnings,
    };
  }

  async editCustomRole(params: {
    guild: Guild;
    userId: string;
    name?: string;
    primaryColor?: `#${string}`;
    secondaryColor?: `#${string}` | null;
    clearGradient?: boolean;
    iconBuffer?: Buffer | null;
    unicodeEmoji?: string | null;
    clearIcon?: boolean;
  }): Promise<CustomRoleEditOutcome> {
    const { guild, userId } = params;
    const eligibility = await this.checkVisoredStarEligibility(guild, userId);
    if (!eligibility.ok) {
      return eligibility;
    }

    const purchase = await this.getActivePurchaseByItem(guild.id, userId, CUSTOM_ROLE_ITEM_KEY);
    if (!purchase || !purchase.roleId) {
      return {
        ok: false,
        message:
          'Aktif bir kişisel özel rolün bulunmuyor. Önce `#mağaza` üzerinden veya `/özel-rol oluştur` ile satın almalısın.',
      };
    }

    const role = await guild.roles.fetch(purchase.roleId).catch(() => null);
    if (!role) {
      await this.deactivatePurchase(purchase.id);
      return {
        ok: false,
        message: 'Özel rolün sunucuda bulunamadı veya silinmiş. Yeniden oluşturabilirsin.',
      };
    }

    if (
      params.name !== undefined &&
      (params.name.trim().length === 0 || params.name.trim().length > 50)
    ) {
      return { ok: false, message: 'Rol adı 1 ile 50 karakter arasında olmalıdır.' };
    }

    try {
      const { role: updated, warnings } = await this.editRoleWithFallbacks(role, {
        ...(params.name !== undefined ? { name: params.name.trim() } : {}),
        ...(params.primaryColor !== undefined ? { primaryColor: params.primaryColor } : {}),
        ...(params.secondaryColor !== undefined ? { secondaryColor: params.secondaryColor } : {}),
        ...(params.clearGradient !== undefined ? { clearGradient: params.clearGradient } : {}),
        ...(params.iconBuffer !== undefined ? { iconBuffer: params.iconBuffer } : {}),
        ...(params.unicodeEmoji !== undefined ? { unicodeEmoji: params.unicodeEmoji } : {}),
        ...(params.clearIcon !== undefined ? { clearIcon: params.clearIcon } : {}),
        reason: `Kişisel özel rol düzenleme: ${userId}`,
      });

      return {
        ok: true,
        roleId: updated.id,
        roleName: updated.name,
        warnings,
      };
    } catch (err) {
      logger.warn(
        { err, guildId: guild.id, userId, roleId: role.id },
        'Failed editing custom role',
      );
      return {
        ok: false,
        message: 'Özel rol güncellenirken bir hata oluştu; botun rol hiyerarşisini kontrol et.',
      };
    }
  }

  async deleteCustomRole(guild: Guild, userId: string): Promise<{ ok: boolean; message: string }> {
    const purchase = await this.getActivePurchaseByItem(guild.id, userId, CUSTOM_ROLE_ITEM_KEY);
    if (!purchase) {
      return { ok: false, message: 'Aktif bir kişisel özel rolün bulunmuyor.' };
    }

    if (purchase.roleId) {
      const role = await guild.roles.fetch(purchase.roleId).catch(() => null);
      if (role) {
        await role.delete('Kullanıcı kişisel özel rolünü sildi').catch((err: unknown) => {
          logger.warn({ err, roleId: purchase.roleId }, 'Failed deleting custom role');
        });
      }
    }

    await this.deactivatePurchase(purchase.id);
    return { ok: true, message: 'Kişisel özel rolün sunucudan kaldırıldı.' };
  }

  dispose(): void {
    if (this.maintenanceTimer) {
      clearInterval(this.maintenanceTimer);
      this.maintenanceTimer = null;
    }
    for (const timer of this.expiryTimers.values()) {
      clearTimeout(timer);
    }
    this.expiryTimers.clear();
  }
}
