import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  StringSelectMenuBuilder,
  TextDisplayBuilder,
  ThumbnailBuilder,
} from 'discord.js';
import { ECONOMY_CONFIG } from '../config/economy.js';
import type { GuildSettings } from '../services/engagementService.js';
import {
  getActiveShopDiscount,
  getEffectiveShopPrice,
  type ShopCategory,
  type ShopItem,
  type UserPurchase,
} from '../services/shopService.js';
import { UI_COLORS } from './ui.js';

export type ShopTab = 'color' | 'perks' | 'inventory';

const DISCOUNT_CATEGORY_LABELS: Record<'all' | ShopCategory, string> = {
  all: 'Tüm Mağaza',
  color: 'Renk Rolleri',
  special_role: 'Özel Roller',
  chat_perm: 'Sohbet Yetkileri',
  custom_role: 'Kişisel Özel Rol',
};

function formatDiscountBanner(settings?: GuildSettings): string | null {
  if (!settings) return null;
  const active = getActiveShopDiscount(settings);
  if (!active) return null;
  const catLabel = DISCOUNT_CATEGORY_LABELS[active.category];
  const endsPart = active.endsAt ? `  •  ⏳ <t:${Math.floor(active.endsAt / 1000)}:R>` : '';
  return `> 🔥 **KAMPANYA AKTİF:** **%${active.percent} İndirim** *(${catLabel})*${endsPart}`;
}

function formatPriceText(
  item: ShopItem,
  settings?: GuildSettings,
): {
  inline: string;
  finalPrice: number;
} {
  if (!settings) {
    return { inline: `\`${item.price} VP\``, finalPrice: item.price };
  }
  const { finalPrice, originalPrice, discountPercent } = getEffectiveShopPrice(item, settings);
  if (discountPercent > 0) {
    return {
      inline: `~~${originalPrice}~~ \`${finalPrice} VP\` **(-%${discountPercent})**`,
      finalPrice,
    };
  }
  return { inline: `\`${item.price} VP\``, finalPrice: item.price };
}

function sep(divider = true): SeparatorBuilder {
  return new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(divider);
}

function formatDurationBadge(days: number | null): string {
  return days === null ? 'Kalıcı' : `${days} Gün`;
}

export function buildShopCard(params: {
  userId: string;
  avatarUrl?: string;
  visoPoints: number;
  items: ShopItem[];
  activePurchases: UserPurchase[];
  mainChatChannelId: string | null;
  activeTab: ShopTab;
  settings?: GuildSettings;
}): ContainerBuilder {
  const { visoPoints, items, activePurchases, mainChatChannelId, activeTab, settings } = params;
  const activeColor = activePurchases.find((p) => p.category === 'color');
  const discountBanner = formatDiscountBanner(settings);

  const headerLines = [
    `## 🛒 VisoPuan Mağazası`,
    `<@${params.userId}>  •  💎 **Bakiyen:** \`${visoPoints} ${ECONOMY_CONFIG.currencyName}\``,
  ];
  if (discountBanner) {
    headerLines.push(discountBanner);
  }
  const headerText = headerLines.join('\n');

  const container = new ContainerBuilder().setAccentColor(
    activeTab === 'color'
      ? UI_COLORS.purple
      : activeTab === 'perks'
        ? UI_COLORS.gold
        : UI_COLORS.cyan,
  );

  if (params.avatarUrl) {
    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(headerText))
        .setThumbnailAccessory(new ThumbnailBuilder().setURL(params.avatarUrl)),
    );
  } else {
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(headerText));
  }

  container.addSeparatorComponents(sep());

  if (activeTab === 'color') {
    const colorItems = items.filter((item) => item.category === 'color');
    const colorLines =
      colorItems.length > 0
        ? colorItems.map((item) => {
            const owned = activeColor?.itemKey === item.itemKey ? ' ✅ *Aktif*' : '';
            const rolePreview = item.roleId ? `<@&${item.roleId}>` : item.name;
            const price = formatPriceText(item, settings);
            return `• ${item.emoji} **${item.name}** (${rolePreview}) — ${price.inline} • \`${formatDurationBadge(item.durationDays)}\`${owned}`;
          })
        : ['Bu sunucu için henüz renk rolü eklenmemiş. (`/mağaza-ayar rol-ekle`)'];

    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `**🎨 Renk Rolleri**`,
          `Yeni bir renk rolü aldığında önceki mağaza rengin otomatik olarak değiştirilir.`,
          '',
          ...colorLines,
        ].join('\n'),
      ),
    );

    if (colorItems.length > 0) {
      container.addActionRowComponents(
        new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
          new StringSelectMenuBuilder()
            .setCustomId('magaza-buy:select')
            .setPlaceholder('Satın almak istediğin renk rolünü seç')
            .setMinValues(1)
            .setMaxValues(1)
            .addOptions(
              colorItems.slice(0, 25).map((item) => {
                const { finalPrice } = formatPriceText(item, settings);
                return {
                  label: `${item.name} — ${finalPrice} VisoPuan`,
                  value: item.itemKey,
                  description:
                    `${formatDurationBadge(item.durationDays)} • ${item.description}`.slice(0, 100),
                  emoji: item.emoji,
                };
              }),
            ),
        ),
      );
    }
  } else if (activeTab === 'perks') {
    const perkItems = items.filter(
      (item) =>
        item.category === 'special_role' ||
        item.category === 'chat_perm' ||
        item.category === 'custom_role',
    );
    const chatInfo = mainChatChannelId ? `<#${mainChatChannelId}>` : '`Ayarlanmamış`';

    const perkLines =
      perkItems.length > 0
        ? perkItems.map((item) => {
            const ownedPurchase = activePurchases.find((p) => p.itemKey === item.itemKey);
            const statusText = ownedPurchase
              ? ownedPurchase.expiresAt === null
                ? ' ✅ *Sahipsin*'
                : ` ⏳ <t:${Math.floor(ownedPurchase.expiresAt / 1000)}:R>`
              : '';
            const targetTag =
              item.category === 'custom_role'
                ? ownedPurchase?.roleId
                  ? `<@&${ownedPurchase.roleId}>`
                  : '🌟 *Sadece Visored Star*'
                : item.category === 'special_role' && item.roleId
                  ? `<@&${item.roleId}>`
                  : `Kanal: ${chatInfo}`;
            const price = formatPriceText(item, settings);
            return `• ${item.emoji} **${item.name}** (${targetTag}) — ${price.inline} • \`${formatDurationBadge(item.durationDays)}\`${statusText}\n  -# ${item.description}`;
          })
        : ['Aktif özel rol veya sohbet yetkisi ürünü yok.'];

    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [`**🌟 Özel Roller & Ana Sohbet Yetkileri**`, '', ...perkLines].join('\n'),
      ),
    );

    if (perkItems.length > 0) {
      const buttons = perkItems.slice(0, 5).map((item) => {
        const owned = activePurchases.find((p) => p.itemKey === item.itemKey);
        const isPermanentOwned = owned !== undefined && owned.expiresAt === null;
        const { finalPrice } = formatPriceText(item, settings);
        return new ButtonBuilder()
          .setCustomId(`magaza-buy:item:${item.itemKey}`)
          .setLabel(`${item.name} (${finalPrice} VP)`)
          .setEmoji(item.emoji)
          .setStyle(
            item.category === 'special_role' || item.category === 'custom_role'
              ? ButtonStyle.Success
              : ButtonStyle.Primary,
          )
          .setDisabled(isPermanentOwned || visoPoints < finalPrice);
      });

      container.addActionRowComponents(
        new ActionRowBuilder<ButtonBuilder>().addComponents(...buttons),
      );
    }
  } else {
    const itemByKey = new Map(items.map((i) => [i.itemKey, i]));
    const invLines =
      activePurchases.length > 0
        ? activePurchases.map((p) => {
            const meta = itemByKey.get(p.itemKey);
            const label = meta ? `${meta.emoji} **${meta.name}**` : `\`${p.itemKey}\``;
            const expiry =
              p.expiresAt === null ? '`Kalıcı`' : `Bitiş: <t:${Math.floor(p.expiresAt / 1000)}:R>`;
            const autoTag =
              p.expiresAt !== null
                ? p.autoRenew
                  ? '  •  🔄 **Oto-Yenile: Açık**'
                  : '  •  ⏸️ *Oto-Yenile: Kapalı*'
                : '';
            return `• ${label} — ${expiry}${autoTag}`;
          })
        : ['Henüz mağazadan alınmış aktif bir ürünün yok.'];

    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent([`**🎒 Aktif Ürünlerin**`, '', ...invLines].join('\n')),
    );

    const renewablePurchases = activePurchases.filter((p) => p.expiresAt !== null);
    if (renewablePurchases.length > 0) {
      container.addActionRowComponents(
        new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
          new StringSelectMenuBuilder()
            .setCustomId('magaza:toggle_autorenew')
            .setPlaceholder('🔄 Otomatik yenilemeyi aç/kapatmak için ürün seç')
            .setMinValues(1)
            .setMaxValues(1)
            .addOptions(
              renewablePurchases.slice(0, 25).map((p) => {
                const meta = itemByKey.get(p.itemKey);
                const name = meta?.name ?? p.itemKey;
                return {
                  label:
                    `${p.autoRenew ? '✅ Oto-Yenile Açık' : '⏸️ Oto-Yenile Kapalı'} — ${name}`.slice(
                      0,
                      100,
                    ),
                  value: p.id,
                  description: p.autoRenew
                    ? 'Tıklarsan bu ürünün otomatik yenilemesi kapanır.'
                    : 'Tıklarsan süre bitince bakiyen yeterliyse otomatik yenilenir.',
                  emoji: meta?.emoji ?? '🔄',
                };
              }),
            ),
        ),
      );
    }
  }

  const navButtons = [
    new ButtonBuilder()
      .setCustomId('magaza:tab:color')
      .setLabel('Renk Rolleri')
      .setEmoji('🎨')
      .setStyle(activeTab === 'color' ? ButtonStyle.Primary : ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId('magaza:tab:perks')
      .setLabel('Özel Rol & Yetkiler')
      .setEmoji('🌟')
      .setStyle(activeTab === 'perks' ? ButtonStyle.Primary : ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId('magaza:tab:inventory')
      .setLabel(`Envanterim (${activePurchases.length})`)
      .setEmoji('🎒')
      .setStyle(activeTab === 'inventory' ? ButtonStyle.Primary : ButtonStyle.Secondary),
  ];

  const hasCustomRole = activePurchases.some((p) => p.itemKey === 'custom_personal_role');
  if (hasCustomRole) {
    navButtons.push(
      new ButtonBuilder()
        .setCustomId('ozelrol:status')
        .setLabel('Özel Rolüm')
        .setEmoji('👑')
        .setStyle(ButtonStyle.Success),
    );
  }

  if (activeColor) {
    navButtons.push(
      new ButtonBuilder()
        .setCustomId('magaza:remove_color')
        .setLabel('Rengi Çıkar')
        .setEmoji('🧹')
        .setStyle(ButtonStyle.Danger),
    );
  }

  container
    .addSeparatorComponents(sep(false))
    .addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(...navButtons));

  return container;
}

export function buildShopConfigCard(settings: GuildSettings, items: ShopItem[]): ContainerBuilder {
  const mainChatText = settings.mainChatChannelId
    ? `<#${settings.mainChatChannelId}>`
    : '`Ayarlı değil (/mağaza-ayar sohbet-kanalı)`';
  const shopChannelText = settings.shopChannelId
    ? `<#${settings.shopChannelId}>`
    : '`Ayarlı değil (/mağaza-ayar mağaza-kanalı)`';
  const discountBanner = formatDiscountBanner(settings);

  const itemLines = items.slice(0, 20).map((item) => {
    const status = item.enabled ? '✅' : '❌';
    const price = formatPriceText(item, settings);
    return `${status} \`${item.itemKey}\` — ${item.emoji} **${item.name}**: ${price.inline} (${formatDurationBadge(item.durationDays)})`;
  });

  return new ContainerBuilder()
    .setAccentColor(UI_COLORS.brand)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `## ⚙️ Mağaza Yapılandırması`,
          `> 🛒 **Sabit Mağaza Kanalı:** ${shopChannelText}`,
          `> 💬 **Ana Sohbet Kanalı (Resim/Sticker yetkisi için):** ${mainChatText}`,
          `> 📦 **Toplam Ürün:** \`${items.length}\``,
          ...(discountBanner ? [discountBanner] : []),
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        itemLines.length > 0 ? itemLines.join('\n') : 'Henüz mağaza ürünü tanımlanmamış.',
      ),
    )
    .addSeparatorComponents(sep(false))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '-# Düzenlemek için `/mağaza-ayar mağaza-kanalı`, `/mağaza-ayar fiyat`, `/mağaza-ayar indirim`, `/mağaza-ayar sohbet-kanalı`, `/mağaza-ayar rol-ekle` komutlarını kullan.',
      ),
    );
}

export function buildPublicShopShowcaseCard(
  settings: GuildSettings,
  items: ShopItem[],
  guildIconUrl?: string,
): ContainerBuilder {
  const perkItems = items.filter(
    (item) =>
      item.category === 'special_role' ||
      item.category === 'chat_perm' ||
      item.category === 'custom_role',
  );
  const colorItems = items.filter((item) => item.category === 'color');
  const chatInfo = settings.mainChatChannelId
    ? `<#${settings.mainChatChannelId}>`
    : '`Ayarlanmamış`';
  const discountBanner = formatDiscountBanner(settings);

  const headerText = [
    `# 🛒 VisoPuan Mağazası`,
    `Sohbetten, günlük ödülden ve etkinliklerden kazandığın **VisoPuan**'ları burada harcayabilirsin!`,
    ...(discountBanner ? [discountBanner] : []),
  ].join('\n');

  const container = new ContainerBuilder().setAccentColor(UI_COLORS.gold);

  if (guildIconUrl) {
    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(headerText))
        .setThumbnailAccessory(new ThumbnailBuilder().setURL(guildIconUrl)),
    );
  } else {
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(headerText));
  }

  container.addSeparatorComponents(sep());

  if (perkItems.length > 0) {
    const perkLines = perkItems.map((item) => {
      const targetTag =
        item.category === 'custom_role'
          ? '🌟 *Sadece Visored Star • Gradyan + İkon*'
          : item.category === 'special_role' && item.roleId
            ? `<@&${item.roleId}>`
            : `Kanal: ${chatInfo}`;
      const price = formatPriceText(item, settings);
      return `• ${item.emoji} **${item.name}** (${targetTag}) — ${price.inline} • \`${formatDurationBadge(item.durationDays)}\`\n  -# ${item.description}`;
    });
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [`**🌟 Özel Roller & Ana Sohbet Yetkileri**`, ...perkLines].join('\n'),
      ),
    );

    const perkButtons = perkItems.slice(0, 5).map((item) => {
      const { finalPrice } = formatPriceText(item, settings);
      return new ButtonBuilder()
        .setCustomId(`magaza-pub:buy:${item.itemKey}`)
        .setLabel(`${item.name} (${finalPrice} VP)`)
        .setEmoji(item.emoji)
        .setStyle(
          item.category === 'special_role' || item.category === 'custom_role'
            ? ButtonStyle.Success
            : ButtonStyle.Primary,
        );
    });

    container.addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(...perkButtons),
    );
  }

  if (colorItems.length > 0) {
    container.addSeparatorComponents(sep(false));
    const colorLines = colorItems.map((item) => {
      const preview = item.roleId ? `<@&${item.roleId}>` : item.name;
      const price = formatPriceText(item, settings);
      return `${item.emoji} ${preview} ${price.inline}`;
    });
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `**🎨 Renk Rolleri** *(${formatDurationBadge(colorItems[0]?.durationDays ?? 30)})*`,
          colorLines.join('  •  '),
        ].join('\n'),
      ),
    );

    container.addActionRowComponents(
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId('magaza-pub:color')
          .setPlaceholder('🎨 Renk rolü satın almak için tıkla ve seç')
          .setMinValues(1)
          .setMaxValues(1)
          .addOptions(
            colorItems.slice(0, 25).map((item) => {
              const { finalPrice } = formatPriceText(item, settings);
              return {
                label: `${item.name} — ${finalPrice} VisoPuan`,
                value: item.itemKey,
                description:
                  `${formatDurationBadge(item.durationDays)} • ${item.description}`.slice(0, 100),
                emoji: item.emoji,
              };
            }),
          ),
      ),
    );
  }

  container
    .addSeparatorComponents(sep(false))
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId('magaza-pub:inventory')
          .setLabel('Bakiyem & Envanterim')
          .setEmoji('🎒')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId('ozelrol:status')
          .setLabel('Özel Rolüm')
          .setEmoji('👑')
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId('magaza-pub:remove_color')
          .setLabel('Rengimi Çıkar')
          .setEmoji('🧹')
          .setStyle(ButtonStyle.Danger),
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '-# Tüm satın almalar sadece sana özel yanıtla onaylanır; yeni bir renk aldığında eski rengin otomatik çıkarılır.',
      ),
    );

  return container;
}

export function buildCustomRoleStatusCard(params: {
  roleId: string;
  primaryHex: string;
  secondaryHex?: string | null;
  iconLabel: string;
  expiresAt: number | null;
  extendPrice?: number | null;
}): ContainerBuilder {
  const secondaryText = params.secondaryHex ? ` → \`${params.secondaryHex}\` *(Gradyan)*` : '';
  const expiry =
    params.expiresAt === null
      ? '`Kalıcı`'
      : `<t:${Math.floor(params.expiresAt / 1000)}:R> (<t:${Math.floor(params.expiresAt / 1000)}:f>)`;
  const extendLabel =
    params.extendPrice !== undefined && params.extendPrice !== null
      ? `Süreyi Uzat (${params.extendPrice} VP)`
      : 'Süreyi Uzat';

  const buttons = [
    new ButtonBuilder()
      .setCustomId('ozelrol:edit_modal')
      .setLabel('Düzenle (Ücretsiz)')
      .setEmoji('✏️')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId('magaza-pub:buy:custom_personal_role')
      .setLabel(extendLabel)
      .setEmoji('⏳')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId('ozelrol:delete_ask')
      .setLabel('Rolü Sil')
      .setEmoji('🗑️')
      .setStyle(ButtonStyle.Danger),
  ];

  return new ContainerBuilder()
    .setAccentColor(UI_COLORS.purple)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent('## 👑 Kişisel Özel Rol Durumun'))
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `> 🏷️ **Rol:** <@&${params.roleId}>`,
          `> 🎨 **Renk:** \`${params.primaryHex}\`${secondaryText}`,
          `> 🖼️ **İkon:** ${params.iconLabel}`,
          `> ⏳ **Bitiş:** ${expiry}`,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep(false))
    .addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(...buttons))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '-# Dosya yükleyerek ikon eklemek için `/özel-rol düzenle` komutunu kullanabilirsin.',
      ),
    );
}

export function buildCustomRoleDeleteConfirmCard(roleId: string): ContainerBuilder {
  return new ContainerBuilder()
    .setAccentColor(UI_COLORS.rose)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          '### 🗑️ Kişisel Özel Rolünü Silmek İstediğine Emin misin?',
          `<@&${roleId}> rolü sunucudan kalıcı olarak silinecek ve kalan süre iade edilmeyecektir.`,
        ].join('\n'),
      ),
    )
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId('ozelrol:delete_confirm')
          .setLabel('Evet, Rolümü Kalıcı Sil')
          .setEmoji('🗑️')
          .setStyle(ButtonStyle.Danger),
      ),
    );
}
