import type { Guild } from 'discord.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildDefaultShopItems, KNOWN_GUILD_DEFAULTS } from '../src/config/shopCatalog.js';
import { createDatabase } from '../src/db/database.js';
import { SqliteRepository } from '../src/db/sqliteRepository.js';
import { EngagementService } from '../src/services/engagementService.js';
import { getEffectiveShopPrice, ShopService } from '../src/services/shopService.js';

const GUILD_ID = KNOWN_GUILD_DEFAULTS.guildId;
const MAIN_CHAT_ID = KNOWN_GUILD_DEFAULTS.mainChatChannelId;

function createMockShopGuild() {
  const memberRoles = new Set<string>();
  const channelOverwritesEdit = vi.fn(() => Promise.resolve());

  const roleAdd = vi.fn((roleId: string) => {
    memberRoles.add(roleId);
    return Promise.resolve();
  });
  const roleRemove = vi.fn((roleId: string) => {
    memberRoles.delete(roleId);
    return Promise.resolve();
  });

  const guild = {
    id: GUILD_ID,
    members: {
      me: {
        permissions: { has: () => true },
        roles: { highest: { position: 113 } },
      },
      fetch: vi.fn(() =>
        Promise.resolve({
          roles: {
            cache: { has: (id: string) => memberRoles.has(id) },
            add: roleAdd,
            remove: roleRemove,
          },
        }),
      ),
    },
    roles: {
      fetch: vi.fn((id: string) => Promise.resolve({ id, name: `Role-${id}`, position: 70 })),
    },
    channels: {
      fetch: vi.fn((id: string) => {
        if (id === MAIN_CHAT_ID) {
          return Promise.resolve({
            id: MAIN_CHAT_ID,
            isTextBased: () => true,
            permissionsFor: () => ({ has: () => true }),
            permissionOverwrites: { edit: channelOverwritesEdit },
          });
        }
        return Promise.resolve(null);
      }),
    },
  };

  return {
    guild: guild as unknown as Guild,
    memberRoles,
    roleAdd,
    roleRemove,
    channelOverwritesEdit,
  };
}

describe('ShopService', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    vi.useRealTimers();
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
  });

  async function setup() {
    vi.useFakeTimers();
    const nowMs = Date.UTC(2026, 5, 1, 12, 0, 0);
    vi.setSystemTime(nowMs);

    const repo = new SqliteRepository(createDatabase(':memory:'));
    const engagement = new EngagementService(repo, { now: () => nowMs });
    const shop = new ShopService(repo, engagement, { now: () => nowMs });

    await engagement.updateGuildSettings(GUILD_ID, { mainChatChannelId: MAIN_CHAT_ID });
    await shop.seedDefaultItems(buildDefaultShopItems(GUILD_ID));

    cleanups.push(async () => {
      shop.dispose();
      await repo.close();
    });

    return { engagement, shop };
  }

  it('seeds Visored Star, 13 color roles, and main chat permissions, and switches active colors cleanly', async () => {
    const { engagement, shop } = await setup();
    const { guild, memberRoles, roleRemove } = createMockShopGuild();

    const items = await shop.getItems(GUILD_ID);
    expect(items.some((i) => i.itemKey === 'role_visored_star')).toBe(true);
    const colorItems = items.filter((i) => i.category === 'color');
    expect(colorItems.length).toBe(13);
    expect(colorItems.every((i) => i.price === 500)).toBe(true);
    expect(items.filter((i) => i.category === 'chat_perm').length).toBe(2);

    const noPoints = await shop.purchaseItem({ guild, userId: 'u1', itemKey: 'color_derin_mor' });
    expect(noPoints.ok).toBe(false);

    await engagement.adjustTestStats(GUILD_ID, 'u1', { pointsDelta: 1200 });
    const c1 = await shop.purchaseItem({ guild, userId: 'u1', itemKey: 'color_derin_mor' });
    expect(c1.ok).toBe(true);
    expect(memberRoles.has('1390026499578527935')).toBe(true);

    const c2 = await shop.purchaseItem({ guild, userId: 'u1', itemKey: 'color_altin_sari' });
    expect(c2.ok).toBe(true);
    expect(roleRemove).toHaveBeenCalledWith('1390026499578527935', expect.any(String));
    expect(memberRoles.has('1390026499578527935')).toBe(false);
    expect(memberRoles.has('1390047739932315708')).toBe(true);
    expect((await engagement.getProfile(GUILD_ID, 'u1')).visoPoints).toBe(200);
  });

  it('migrates legacy 25 VP color roles to 500 VP without overwriting custom admin prices', async () => {
    const { shop } = await setup();

    await shop.updateItem(GUILD_ID, 'color_derin_mor', { price: 25 });
    await shop.updateItem(GUILD_ID, 'color_altin_sari', { price: 750 });

    const migrated = await shop.migrateDefaultColorPrices(GUILD_ID);
    expect(migrated).toBe(1);
    expect((await shop.getItem(GUILD_ID, 'color_derin_mor'))?.price).toBe(500);
    expect((await shop.getItem(GUILD_ID, 'color_altin_sari'))?.price).toBe(750);
  });

  it('grants/extends monthly Visored Star (1000 VP / 30d) and chat permissions, and migrates legacy economy prices', async () => {
    const { engagement, shop } = await setup();
    const { guild, memberRoles, channelOverwritesEdit } = createMockShopGuild();

    await engagement.adjustTestStats(GUILD_ID, 'u1', { pointsDelta: 2500 });

    const star1 = await shop.purchaseItem({ guild, userId: 'u1', itemKey: 'role_visored_star' });
    expect(star1.ok).toBe(true);
    expect(memberRoles.has(KNOWN_GUILD_DEFAULTS.visoredStarRoleId)).toBe(true);
    expect((await engagement.getProfile(GUILD_ID, 'u1')).visoPoints).toBe(1500);

    // Buying Visored Star again extends the 30-day VIP duration
    const star2 = await shop.purchaseItem({ guild, userId: 'u1', itemKey: 'role_visored_star' });
    expect(star2.ok && star2.extended).toBe(true);
    expect((await engagement.getProfile(GUILD_ID, 'u1')).visoPoints).toBe(500);

    const attach = await shop.purchaseItem({ guild, userId: 'u1', itemKey: 'perm_attach_files' });
    expect(attach.ok).toBe(true);
    expect(channelOverwritesEdit).toHaveBeenCalledWith(
      'u1',
      { AttachFiles: true, EmbedLinks: true },
      expect.any(Object),
    );

    const stickers = await shop.purchaseItem({
      guild,
      userId: 'u1',
      itemKey: 'perm_external_stickers',
    });
    expect(stickers.ok).toBe(true);
    expect(channelOverwritesEdit).toHaveBeenCalledWith(
      'u1',
      { UseExternalEmojis: true, UseExternalStickers: true },
      expect.any(Object),
    );

    const extended = await shop.purchaseItem({ guild, userId: 'u1', itemKey: 'perm_attach_files' });
    expect(extended.ok && extended.extended).toBe(true);

    // Verify legacy price migration works idempotently
    await shop.updateItem(GUILD_ID, 'role_visored_star', { price: 150, durationDays: null });
    await shop.updateItem(GUILD_ID, 'perm_attach_files', { price: 40 });
    await shop.updateItem(GUILD_ID, 'perm_external_stickers', { price: 35 });

    const migrated = await shop.migrateBalancedEconomyPrices(GUILD_ID);
    expect(migrated).toBe(3);
    const starItem = await shop.getItem(GUILD_ID, 'role_visored_star');
    expect(starItem?.price).toBe(1000);
    expect(starItem?.durationDays).toBe(30);
    expect((await shop.getItem(GUILD_ID, 'perm_attach_files'))?.price).toBe(120);
    expect((await shop.getItem(GUILD_ID, 'perm_external_stickers'))?.price).toBe(100);
  });

  it('applies active shop discount campaigns and toggles auto-renew on timed purchases', async () => {
    const { engagement, shop } = await setup();
    const { guild } = createMockShopGuild();

    const endsAt = Date.UTC(2026, 5, 2, 12, 0, 0);
    const discountedSettings = await engagement.updateGuildSettings(GUILD_ID, {
      shopDiscountPercent: 20,
      shopDiscountCategory: 'color',
      shopDiscountEndsAt: endsAt,
    });

    const colorItem = (await shop.getItem(GUILD_ID, 'color_derin_mor'))!;
    const starItem = (await shop.getItem(GUILD_ID, 'role_visored_star'))!;
    expect(
      getEffectiveShopPrice(colorItem, discountedSettings, Date.UTC(2026, 5, 1, 12, 0, 0)),
    ).toEqual({
      finalPrice: 400,
      originalPrice: 500,
      discountPercent: 20,
    });
    expect(
      getEffectiveShopPrice(starItem, discountedSettings, Date.UTC(2026, 5, 1, 12, 0, 0)),
    ).toEqual({
      finalPrice: 1000,
      originalPrice: 1000,
      discountPercent: 0,
    });

    await engagement.adjustTestStats(GUILD_ID, 'u1', { pointsDelta: 450 });
    const bought = await shop.purchaseItem({ guild, userId: 'u1', itemKey: 'color_derin_mor' });
    expect(bought.ok).toBe(true);
    if (bought.ok) {
      expect(bought.paidPrice).toBe(400);
      expect(bought.newBalance).toBe(50);

      const toggledOn = await shop.togglePurchaseAutoRenew(GUILD_ID, 'u1', bought.purchase.id);
      expect(toggledOn.ok).toBe(true);
      expect(toggledOn.autoRenew).toBe(true);

      const active = await shop.getActivePurchaseByItem(GUILD_ID, 'u1', 'color_derin_mor');
      expect(active?.autoRenew).toBe(true);
    }
  });
});
