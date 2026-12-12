import { ECONOMY_CONFIG } from './economy.js';
import type { ShopItem } from '../services/shopService.js';

export const KNOWN_GUILD_DEFAULTS = {
  guildId: '1289651738046890086',
  mainChatChannelId: '1486492586339471551',
  shopChannelId: '1579931752397279382',
  visoredStarRoleId: '1579923682623758456',
} as const;

export const CUSTOM_ROLE_ITEM_KEY = 'custom_personal_role';

const KNOWN_COLOR_ROLES: ReadonlyArray<{
  key: string;
  name: string;
  emoji: string;
  roleId: string;
  hex: string;
}> = [
  {
    key: 'color_derin_mor',
    name: 'Derin Mor',
    emoji: '🟣',
    roleId: '1390026499578527935',
    hex: '#27087E',
  },
  {
    key: 'color_parlak_mor',
    name: 'Parlak Mor',
    emoji: '🔮',
    roleId: '1390027623098351870',
    hex: '#AA00FF',
  },
  {
    key: 'color_pastel_pembe',
    name: 'Pastel Pembe',
    emoji: '🌸',
    roleId: '1390041828040114196',
    hex: '#F3A2B3',
  },
  {
    key: 'color_altin_sari',
    name: 'Altın Sarısı',
    emoji: '💛',
    roleId: '1390047739932315708',
    hex: '#FDE281',
  },
  {
    key: 'color_neon_yesil',
    name: 'Neon Yeşil',
    emoji: '💚',
    roleId: '1390049393637593292',
    hex: '#7CEB0E',
  },
  {
    key: 'color_mint_yesil',
    name: 'Mint Yeşili',
    emoji: '🌿',
    roleId: '1390035107191980083',
    hex: '#92DDC0',
  },
  {
    key: 'color_turkuaz',
    name: 'Turkuaz',
    emoji: '🩵',
    roleId: '1390044274585763950',
    hex: '#047575',
  },
  {
    key: 'color_gumus_gri',
    name: 'Gümüş Gri',
    emoji: '🩶',
    roleId: '1390050098876121129',
    hex: '#8799AE',
  },
  {
    key: 'color_bronz',
    name: 'Bronz Kahve',
    emoji: '🤎',
    roleId: '1390056816397910210',
    hex: '#614423',
  },
  {
    key: 'color_lacivert',
    name: 'Gece Laciverti',
    emoji: '💙',
    roleId: '1390045289322254366',
    hex: '#041225',
  },
  {
    key: 'color_zumrut',
    name: 'Zümrüt Koyu',
    emoji: '🌲',
    roleId: '1390049393796841522',
    hex: '#00180F',
  },
  {
    key: 'color_bordo',
    name: 'Bordo Siyah',
    emoji: '🍷',
    roleId: '1390049290352726046',
    hex: '#290002',
  },
  {
    key: 'color_siyah',
    name: 'Gece Siyahı',
    emoji: '🖤',
    roleId: '1390049394358878368',
    hex: '#181020',
  },
];

export function buildDefaultShopItems(guildId: string): ShopItem[] {
  const items: ShopItem[] = [
    {
      guildId,
      itemKey: CUSTOM_ROLE_ITEM_KEY,
      category: 'custom_role',
      name: 'Kişisel Özel Rol',
      description:
        'Yalnızca Visored Star üyelerine özel! Kendi rol adını, düz/gradyan rengini ve rol ikonunu oluştur.',
      emoji: '👑',
      price: ECONOMY_CONFIG.shop.defaultCustomRolePrice,
      durationDays: ECONOMY_CONFIG.shop.defaultCustomRoleDurationDays,
      roleId: null,
      permKey: null,
      enabled: true,
      sortOrder: 2,
    },
    {
      guildId,
      itemKey: 'perm_attach_files',
      category: 'chat_perm',
      name: 'Ana Sohbette Resim Atma',
      description: 'Ana sohbet kanalında fotoğraf, video ve dosya paylaşma yetkisi verir.',
      emoji: '🖼️',
      price: ECONOMY_CONFIG.shop.defaultAttachFilesPrice,
      durationDays: ECONOMY_CONFIG.shop.defaultPermDurationDays,
      roleId: null,
      permKey: 'attach_files',
      enabled: true,
      sortOrder: 10,
    },
    {
      guildId,
      itemKey: 'perm_external_stickers',
      category: 'chat_perm',
      name: 'Harici Sticker & Emoji',
      description:
        'Ana sohbet kanalında başka sunuculardan emoji ve sticker kullanma yetkisi verir.',
      emoji: '✨',
      price: ECONOMY_CONFIG.shop.defaultExternalStickersPrice,
      durationDays: ECONOMY_CONFIG.shop.defaultPermDurationDays,
      roleId: null,
      permKey: 'external_stickers',
      enabled: true,
      sortOrder: 11,
    },
  ];

  if (guildId === KNOWN_GUILD_DEFAULTS.guildId) {
    items.unshift({
      guildId,
      itemKey: 'role_visored_star',
      category: 'special_role',
      name: 'Visored Star',
      description:
        'Sunucunun prestijli aylık VIP üye rolü (30 gün) — Kişisel Özel Rol açma kilidini açar!',
      emoji: '🌟',
      price: ECONOMY_CONFIG.shop.defaultSpecialRolePrice,
      durationDays: ECONOMY_CONFIG.shop.defaultSpecialRoleDurationDays,
      roleId: KNOWN_GUILD_DEFAULTS.visoredStarRoleId,
      permKey: null,
      enabled: true,
      sortOrder: 1,
    });

    KNOWN_COLOR_ROLES.forEach((color, idx) => {
      items.push({
        guildId,
        itemKey: color.key,
        category: 'color',
        name: color.name,
        description: `${color.hex} renk rolü (${ECONOMY_CONFIG.shop.defaultColorDurationDays} gün).`,
        emoji: color.emoji,
        price: ECONOMY_CONFIG.shop.defaultColorPrice,
        durationDays: ECONOMY_CONFIG.shop.defaultColorDurationDays,
        roleId: color.roleId,
        permKey: null,
        enabled: true,
        sortOrder: 20 + idx,
      });
    });
  }

  return items;
}
