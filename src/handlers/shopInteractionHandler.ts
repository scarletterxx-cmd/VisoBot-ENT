import {
  ActionRowBuilder,
  MessageFlags,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type ModalSubmitInteraction,
  type StringSelectMenuInteraction,
} from 'discord.js';
import type { VisoClient } from '../client/VisoClient.js';
import { ECONOMY_CONFIG } from '../config/economy.js';
import { CUSTOM_ROLE_ITEM_KEY } from '../config/shopCatalog.js';
import {
  downloadRoleIconBuffer,
  getEffectiveShopPrice,
  parseHexColor,
} from '../services/shopService.js';
import { dispatchAuditLog } from '../utils/auditLog.js';
import {
  buildCustomRoleDeleteConfirmCard,
  buildCustomRoleStatusCard,
  buildShopCard,
  type ShopTab,
} from '../utils/shopUi.js';
import { buildInfoCard, UI_COLORS, v2Payload } from '../utils/ui.js';

function buildCustomRoleCreateModal(): ModalBuilder {
  return new ModalBuilder()
    .setCustomId('magaza-custom-role:create')
    .setTitle('👑 Kişisel Özel Rol Oluştur')
    .addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('role_name')
          .setLabel('Rol Adı (1-50 karakter)')
          .setPlaceholder('Örn: Gece Yıldızı')
          .setStyle(TextInputStyle.Short)
          .setMinLength(1)
          .setMaxLength(50)
          .setRequired(true),
      ),
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('primary_color')
          .setLabel('Ana Renk (Hex Kodu)')
          .setPlaceholder('#FF2E93')
          .setStyle(TextInputStyle.Short)
          .setMinLength(6)
          .setMaxLength(7)
          .setRequired(true),
      ),
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('secondary_color')
          .setLabel('2. Gradyan Rengi (Opsiyonel Hex)')
          .setPlaceholder('#6C5CE7 (düz renk için boş bırak)')
          .setStyle(TextInputStyle.Short)
          .setMaxLength(7)
          .setRequired(false),
      ),
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('icon_input')
          .setLabel('İkon: Emoji veya https:// PNG/JPG (Opsiyonel)')
          .setPlaceholder('Örn: 🔥 veya https://... (dosya için /özel-rol)')
          .setStyle(TextInputStyle.Short)
          .setMaxLength(300)
          .setRequired(false),
      ),
    );
}

function buildCustomRoleEditModal(defaults: {
  name: string;
  primaryHex: string;
  secondaryHex: string | null;
  unicodeEmoji: string | null;
}): ModalBuilder {
  const secondaryInput = new TextInputBuilder()
    .setCustomId('secondary_color')
    .setLabel('2. Gradyan Rengi (Boş bırakırsan düz renk)')
    .setPlaceholder('#6C5CE7 (düz renk için boş bırak)')
    .setStyle(TextInputStyle.Short)
    .setMaxLength(7)
    .setRequired(false);
  if (defaults.secondaryHex) {
    secondaryInput.setValue(defaults.secondaryHex);
  }

  const iconInput = new TextInputBuilder()
    .setCustomId('icon_input')
    .setLabel('İkon: Emoji, https:// URL veya "kaldır"')
    .setPlaceholder('Değiştirmemek için boş bırak, silmek için: kaldır')
    .setStyle(TextInputStyle.Short)
    .setMaxLength(300)
    .setRequired(false);
  if (defaults.unicodeEmoji) {
    iconInput.setValue(defaults.unicodeEmoji);
  }

  return new ModalBuilder()
    .setCustomId('magaza-custom-role:edit')
    .setTitle('✏️ Kişisel Özel Rolü Düzenle')
    .addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('role_name')
          .setLabel('Rol Adı (1-50 karakter)')
          .setStyle(TextInputStyle.Short)
          .setMinLength(1)
          .setMaxLength(50)
          .setValue(defaults.name.slice(0, 50))
          .setRequired(true),
      ),
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('primary_color')
          .setLabel('Ana Renk (Hex Kodu)')
          .setPlaceholder('#FF2E93')
          .setStyle(TextInputStyle.Short)
          .setMinLength(6)
          .setMaxLength(7)
          .setValue(defaults.primaryHex)
          .setRequired(true),
      ),
      new ActionRowBuilder<TextInputBuilder>().addComponents(secondaryInput),
      new ActionRowBuilder<TextInputBuilder>().addComponents(iconInput),
    );
}

async function renderShopForUser(
  client: VisoClient,
  guildId: string,
  userId: string,
  avatarUrl: string,
  tab: ShopTab,
) {
  const [profile, settings, items, activePurchases] = await Promise.all([
    client.engagement.getProfile(guildId, userId),
    client.engagement.getGuildSettings(guildId),
    client.shop.getItems(guildId),
    client.shop.getActivePurchases(guildId, userId),
  ]);

  return buildShopCard({
    userId,
    avatarUrl,
    visoPoints: profile.visoPoints,
    items,
    activePurchases,
    mainChatChannelId: settings.mainChatChannelId,
    activeTab: tab,
    settings,
  });
}

async function replyWithPurchaseOutcome(
  interaction: ButtonInteraction | StringSelectMenuInteraction,
  itemKey: string,
  options?: { updatePersonalCard?: boolean },
): Promise<void> {
  if (!interaction.inGuild() || !interaction.guild || !interaction.guildId) return;
  const client = interaction.client as VisoClient;

  if (options?.updatePersonalCard) {
    await interaction.deferUpdate();
  } else {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  }

  const res = await client.shop.purchaseItem({
    guild: interaction.guild,
    userId: interaction.user.id,
    itemKey,
  });

  if (!res.ok) {
    const errCard = buildInfoCard({
      title: '❌ Satın Alınamadı',
      description: res.message,
      color: UI_COLORS.rose,
    });
    if (options?.updatePersonalCard) {
      await interaction.followUp(v2Payload(errCard, true));
    } else {
      await interaction.editReply(v2Payload(errCard));
    }
    return;
  }

  if (options?.updatePersonalCard) {
    const card = await renderShopForUser(
      client,
      interaction.guildId,
      interaction.user.id,
      interaction.user.displayAvatarURL(),
      res.item.category === 'color' ? 'color' : 'perks',
    );
    await interaction.editReply(v2Payload(card));
  }

  const expiryText =
    res.purchase.expiresAt === null
      ? '**Kalıcı** olarak hesabına tanımlandı!'
      : `<t:${Math.floor(res.purchase.expiresAt / 1000)}:R> tarihine kadar aktif edildi!`;

  const okCard = buildInfoCard({
    title: res.extended ? '⏳ Süre Uzatıldı!' : '✅ Satın Alma Başarılı!',
    description: [
      `${res.item.emoji} **${res.item.name}** ${expiryText}`,
      `> 💎 **Harcanan:** \`${res.paidPrice} ${ECONOMY_CONFIG.currencyName}\`  •  **Kalan Bakiye:** \`${res.newBalance} ${ECONOMY_CONFIG.currencyName}\``,
    ].join('\n'),
    color: UI_COLORS.emerald,
  });

  void dispatchAuditLog(client, interaction.guildId, {
    title: res.extended ? '⏳ Mağaza Süre Uzatma' : '🛒 Mağaza Satın Alımı',
    description: `<@${interaction.user.id}> üyesi ${res.item.emoji} **${res.item.name}** için \`${res.paidPrice} ${ECONOMY_CONFIG.currencyName}\` harcadı (Kalan: \`${res.newBalance} VP\`).`,
    color: UI_COLORS.emerald,
  });

  if (options?.updatePersonalCard) {
    await interaction.followUp(v2Payload(okCard, true));
  } else {
    await interaction.editReply(v2Payload(okCard));
  }
}

export async function handleShopButton(interaction: ButtonInteraction): Promise<boolean> {
  const [namespace, action, arg] = interaction.customId.split(':');
  if (
    namespace !== 'magaza' &&
    namespace !== 'magaza-buy' &&
    namespace !== 'magaza-pub' &&
    namespace !== 'ozelrol'
  ) {
    return false;
  }

  if (!interaction.inGuild() || !interaction.guild || !interaction.guildId) return true;
  const client = interaction.client as VisoClient;

  if (namespace === 'ozelrol') {
    if (action === 'status') {
      const [purchase, item, settings] = await Promise.all([
        client.shop.getActivePurchaseByItem(
          interaction.guildId,
          interaction.user.id,
          CUSTOM_ROLE_ITEM_KEY,
        ),
        client.shop.getItem(interaction.guildId, CUSTOM_ROLE_ITEM_KEY),
        client.engagement.getGuildSettings(interaction.guildId),
      ]);
      if (!purchase || !purchase.roleId) {
        await interaction.reply(
          v2Payload(
            buildInfoCard({
              title: '👑 Kişisel Özel Rolün Yok',
              description:
                'Aktif bir kişisel özel rolün bulunmuyor. **🌟 Visored Star** isen mağazadaki **Kişisel Özel Rol** butonundan veya `/özel-rol oluştur` komutuyla açabilirsin.',
              color: UI_COLORS.amber,
            }),
            true,
          ),
        );
        return true;
      }

      const role = await interaction.guild.roles.fetch(purchase.roleId).catch(() => null);
      const primaryHex = role
        ? `#${role.colors.primaryColor.toString(16).padStart(6, '0').toUpperCase()}`
        : 'Bilinmiyor';
      const secondaryHex =
        role && role.colors.secondaryColor !== null
          ? `#${role.colors.secondaryColor.toString(16).padStart(6, '0').toUpperCase()}`
          : null;
      const iconLabel = role?.unicodeEmoji ?? (role?.icon ? 'Özel Görsel ✅' : 'Yok');

      const extendPrice = item ? getEffectiveShopPrice(item, settings).finalPrice : null;

      await interaction.reply(
        v2Payload(
          buildCustomRoleStatusCard({
            roleId: purchase.roleId,
            primaryHex,
            secondaryHex,
            iconLabel,
            expiresAt: purchase.expiresAt,
            extendPrice,
          }),
          true,
        ),
      );
      return true;
    }

    if (action === 'edit_modal') {
      const purchase = await client.shop.getActivePurchaseByItem(
        interaction.guildId,
        interaction.user.id,
        CUSTOM_ROLE_ITEM_KEY,
      );
      if (!purchase || !purchase.roleId) {
        await interaction.reply(
          v2Payload(
            buildInfoCard({
              title: '👑 Kişisel Özel Rolün Yok',
              description: 'Düzenlenecek aktif bir kişisel özel rolün bulunmuyor.',
              color: UI_COLORS.amber,
            }),
            true,
          ),
        );
        return true;
      }

      const role = await interaction.guild.roles.fetch(purchase.roleId).catch(() => null);
      if (!role) {
        await interaction.reply(
          v2Payload(
            buildInfoCard({
              title: '⚠️ Rol Bulunamadı',
              description: 'Kişisel rolün Discord sunucusunda bulunamadı.',
              color: UI_COLORS.rose,
            }),
            true,
          ),
        );
        return true;
      }

      const primaryHex = `#${role.colors.primaryColor.toString(16).padStart(6, '0').toUpperCase()}`;
      const secondaryHex =
        role.colors.secondaryColor !== null
          ? `#${role.colors.secondaryColor.toString(16).padStart(6, '0').toUpperCase()}`
          : null;

      await interaction.showModal(
        buildCustomRoleEditModal({
          name: role.name,
          primaryHex,
          secondaryHex,
          unicodeEmoji: role.unicodeEmoji,
        }),
      );
      return true;
    }

    if (action === 'delete_ask') {
      const purchase = await client.shop.getActivePurchaseByItem(
        interaction.guildId,
        interaction.user.id,
        CUSTOM_ROLE_ITEM_KEY,
      );
      if (!purchase || !purchase.roleId) {
        await interaction.reply(
          v2Payload(
            buildInfoCard({
              title: 'ℹ️ Kişisel Özel Rolün Yok',
              description: 'Silinecek aktif bir kişisel özel rolün bulunmuyor.',
              color: UI_COLORS.amber,
            }),
            true,
          ),
        );
        return true;
      }

      await interaction.reply(v2Payload(buildCustomRoleDeleteConfirmCard(purchase.roleId), true));
      return true;
    }

    if (action === 'delete_confirm') {
      await interaction.deferUpdate();
      const res = await client.shop.deleteCustomRole(interaction.guild, interaction.user.id);
      if (res.ok) {
        void dispatchAuditLog(client, interaction.guildId, {
          title: '🗑️ Kişisel Özel Rol Silindi',
          description: `<@${interaction.user.id}> kendi kişisel özel rolünü sildi.`,
          color: UI_COLORS.amber,
        });
      }
      await interaction.editReply({
        components: [
          buildInfoCard({
            title: res.ok ? '🗑️ Özel Rol Silindi' : 'ℹ️ Bilgi',
            description: res.message,
            color: res.ok ? UI_COLORS.amber : UI_COLORS.rose,
          }),
        ],
      });
      return true;
    }

    return true;
  }

  // Public permanent showcase actions (always reply ephemerally, never mutate the public message)
  if (namespace === 'magaza-pub') {
    if (action === 'buy' && arg) {
      if (arg === CUSTOM_ROLE_ITEM_KEY) {
        await handleCustomRoleBuyButton(interaction);
        return true;
      }
      await replyWithPurchaseOutcome(interaction, arg, { updatePersonalCard: false });
      return true;
    }

    if (action === 'inventory') {
      const card = await renderShopForUser(
        client,
        interaction.guildId,
        interaction.user.id,
        interaction.user.displayAvatarURL(),
        'inventory',
      );
      await interaction.reply(v2Payload(card, true));
      return true;
    }

    if (action === 'remove_color') {
      const res = await client.shop.removeActiveColorRole(interaction.guild, interaction.user.id);
      const card = buildInfoCard({
        title: res.ok ? '🧹 Renk Rolü Çıkarıldı' : 'ℹ️ Bilgi',
        description: res.message,
        color: res.ok ? UI_COLORS.emerald : UI_COLORS.amber,
      });
      await interaction.reply(v2Payload(card, true));
      return true;
    }

    return true;
  }

  if (namespace === 'magaza' && action === 'tab') {
    const tab: ShopTab = arg === 'color' || arg === 'inventory' ? arg : 'perks';
    const card = await renderShopForUser(
      client,
      interaction.guildId,
      interaction.user.id,
      interaction.user.displayAvatarURL(),
      tab,
    );
    await interaction.update({ components: [card] });
    return true;
  }

  if (namespace === 'magaza' && action === 'remove_color') {
    const res = await client.shop.removeActiveColorRole(interaction.guild, interaction.user.id);
    if (!res.ok) {
      await interaction.reply(
        v2Payload(
          buildInfoCard({
            title: '⚠️ İşlem Yapılamadı',
            description: res.message,
            color: UI_COLORS.amber,
          }),
          true,
        ),
      );
      return true;
    }

    const card = await renderShopForUser(
      client,
      interaction.guildId,
      interaction.user.id,
      interaction.user.displayAvatarURL(),
      'color',
    );
    await interaction.update({ components: [card] });
    return true;
  }

  if (namespace === 'magaza-buy' && action === 'item' && arg) {
    if (arg === CUSTOM_ROLE_ITEM_KEY) {
      await handleCustomRoleBuyButton(interaction);
      return true;
    }
    await replyWithPurchaseOutcome(interaction, arg, { updatePersonalCard: true });
    return true;
  }

  return true;
}

async function handleCustomRoleBuyButton(interaction: ButtonInteraction): Promise<void> {
  if (!interaction.inGuild() || !interaction.guild || !interaction.guildId) return;
  const client = interaction.client as VisoClient;

  const eligibility = await client.shop.checkVisoredStarEligibility(
    interaction.guild,
    interaction.user.id,
  );
  if (!eligibility.ok) {
    await interaction.reply(
      v2Payload(
        buildInfoCard({
          title: '🌟 Visored Star Gerekli',
          description: eligibility.message,
          color: UI_COLORS.rose,
        }),
        true,
      ),
    );
    return;
  }

  const [item, existing, profile, settings] = await Promise.all([
    client.shop.getItem(interaction.guildId, CUSTOM_ROLE_ITEM_KEY),
    client.shop.getActivePurchaseByItem(
      interaction.guildId,
      interaction.user.id,
      CUSTOM_ROLE_ITEM_KEY,
    ),
    client.engagement.getProfile(interaction.guildId, interaction.user.id),
    client.engagement.getGuildSettings(interaction.guildId),
  ]);

  if (!item || !item.enabled) {
    await interaction.reply(
      v2Payload(
        buildInfoCard({
          title: '❌ Ürün Aktif Değil',
          description: 'Kişisel Özel Rol ürünü şu anda mağazada kapalı.',
          color: UI_COLORS.rose,
        }),
        true,
      ),
    );
    return;
  }

  const { finalPrice } = getEffectiveShopPrice(item, settings);
  if (profile.visoPoints < finalPrice) {
    await interaction.reply(
      v2Payload(
        buildInfoCard({
          title: '💎 Yetersiz Bakiye',
          description: `**${item.emoji} ${item.name}** için **${finalPrice} ${ECONOMY_CONFIG.currencyName}** gerekiyor. Bakiyen: **${profile.visoPoints} ${ECONOMY_CONFIG.currencyName}**.`,
          color: UI_COLORS.amber,
        }),
        true,
      ),
    );
    return;
  }

  const existingRole = existing?.roleId
    ? await interaction.guild.roles.fetch(existing.roleId).catch(() => null)
    : null;

  if (existing && existingRole) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const res = await client.shop.createOrExtendCustomRole({
      guild: interaction.guild,
      userId: interaction.user.id,
    });
    if (!res.ok) {
      await interaction.editReply(
        v2Payload(
          buildInfoCard({
            title: '❌ Süre Uzatılamadı',
            description: res.message,
            color: UI_COLORS.rose,
          }),
        ),
      );
      return;
    }

    const expiryText =
      res.purchase.expiresAt === null
        ? '**Kalıcı**'
        : `<t:${Math.floor(res.purchase.expiresAt / 1000)}:R>`;
    await interaction.editReply(
      v2Payload(
        buildInfoCard({
          title: '⏳ Kişisel Rol Süresi Uzatıldı!',
          description: [
            `<@&${res.roleId}> rolünün süresi ${expiryText} tarihine kadar uzatıldı!`,
            `> 💎 **Kalan Bakiye:** \`${res.newBalance} ${ECONOMY_CONFIG.currencyName}\``,
            `-# Renk, gradyan veya ikonu ücretsiz değiştirmek için \`/özel-rol düzenle\` kullanabilirsin.`,
          ].join('\n'),
          color: UI_COLORS.emerald,
        }),
      ),
    );
    return;
  }

  await interaction.showModal(buildCustomRoleCreateModal());
}

export async function handleShopModal(interaction: ModalSubmitInteraction): Promise<boolean> {
  if (
    interaction.customId !== 'magaza-custom-role:create' &&
    interaction.customId !== 'magaza-custom-role:edit'
  ) {
    return false;
  }
  if (!interaction.inGuild() || !interaction.guild || !interaction.guildId) return true;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const client = interaction.client as VisoClient;
  const isEdit = interaction.customId === 'magaza-custom-role:edit';

  const name = interaction.fields.getTextInputValue('role_name').trim();
  const primaryRaw = interaction.fields.getTextInputValue('primary_color').trim();
  const secondaryRaw = interaction.fields.getTextInputValue('secondary_color').trim();
  const iconRaw = interaction.fields.getTextInputValue('icon_input').trim();

  const primaryColor = parseHexColor(primaryRaw);
  if (!primaryColor) {
    await interaction.editReply(
      v2Payload(
        buildInfoCard({
          title: '⚠️ Geçersiz Ana Renk',
          description: 'Ana renk geçerli bir 6 haneli hex kodu olmalıdır (örn. `#FF2E93`).',
          color: UI_COLORS.rose,
        }),
      ),
    );
    return true;
  }

  let secondaryColor: `#${string}` | null = null;
  if (secondaryRaw.length > 0) {
    secondaryColor = parseHexColor(secondaryRaw);
    if (!secondaryColor) {
      await interaction.editReply(
        v2Payload(
          buildInfoCard({
            title: '⚠️ Geçersiz Gradyan Rengi',
            description:
              '2. gradyan rengi geçerli bir 6 haneli hex kodu olmalıdır (örn. `#6C5CE7`) veya boş bırakılmalıdır.',
            color: UI_COLORS.rose,
          }),
        ),
      );
      return true;
    }
  }

  let iconBuffer: Buffer | null = null;
  let unicodeEmoji: string | null = null;
  let clearIcon = false;
  if (iconRaw.length > 0) {
    const normalizedIcon = iconRaw.toLocaleLowerCase('tr-TR');
    if (isEdit && (normalizedIcon === 'kaldır' || normalizedIcon === 'kaldir' || iconRaw === '-')) {
      clearIcon = true;
    } else if (iconRaw.startsWith('https://') || iconRaw.startsWith('http://')) {
      const downloaded = await downloadRoleIconBuffer(iconRaw);
      if (!downloaded.ok) {
        await interaction.editReply(
          v2Payload(
            buildInfoCard({
              title: '⚠️ İkon Hatası',
              description: downloaded.message,
              color: UI_COLORS.rose,
            }),
          ),
        );
        return true;
      }
      iconBuffer = downloaded.buffer;
    } else {
      unicodeEmoji = iconRaw;
    }
  }

  if (isEdit) {
    const res = await client.shop.editCustomRole({
      guild: interaction.guild,
      userId: interaction.user.id,
      name,
      primaryColor,
      ...(secondaryColor ? { secondaryColor } : {}),
      clearGradient: secondaryColor === null,
      ...(iconBuffer ? { iconBuffer } : {}),
      ...(unicodeEmoji ? { unicodeEmoji } : {}),
      clearIcon,
    });

    if (!res.ok) {
      await interaction.editReply(
        v2Payload(
          buildInfoCard({
            title: '❌ Düzenlenemedi',
            description: res.message,
            color: UI_COLORS.rose,
          }),
        ),
      );
      return true;
    }

    const lines = [
      `👑 <@&${res.roleId}> rolün başarıyla güncellendi!`,
      `> 🎨 **Renk:** \`${primaryColor}\`${secondaryColor ? ` → \`${secondaryColor}\` *(Gradyan)*` : ' *(Düz Renk)*'}`,
    ];
    if (res.warnings.length > 0) {
      lines.push('', ...res.warnings.map((w) => `> ⚠️ ${w}`));
    }

    await interaction.editReply(
      v2Payload(
        buildInfoCard({
          title: '✅ Kişisel Özel Rol Güncellendi',
          description: lines.join('\n'),
          color: UI_COLORS.emerald,
        }),
      ),
    );
    return true;
  }

  const res = await client.shop.createOrExtendCustomRole({
    guild: interaction.guild,
    userId: interaction.user.id,
    name,
    primaryColor,
    secondaryColor,
    iconBuffer,
    unicodeEmoji,
  });

  if (!res.ok) {
    await interaction.editReply(
      v2Payload(
        buildInfoCard({
          title: '❌ Özel Rol Oluşturulamadı',
          description: res.message,
          color: UI_COLORS.rose,
        }),
      ),
    );
    return true;
  }

  const expiryText =
    res.purchase.expiresAt === null
      ? '**Kalıcı**'
      : `<t:${Math.floor(res.purchase.expiresAt / 1000)}:R>`;
  const lines = [
    `👑 <@&${res.roleId}> rolün başarıyla oluşturuldu ve hesabına eklendi!`,
    `> 🎨 **Renk:** \`${primaryColor}\`${secondaryColor ? ` → \`${secondaryColor}\` *(Gradyan)*` : ''}`,
    `> ⏳ **Süre:** ${expiryText}  •  💎 **Kalan Bakiye:** \`${res.newBalance} ${ECONOMY_CONFIG.currencyName}\``,
  ];
  if (res.warnings.length > 0) {
    lines.push('', ...res.warnings.map((w) => `> ⚠️ ${w}`));
  }
  lines.push(
    '',
    '-# İstediğin zaman `/özel-rol düzenle` ile adını, gradyanını veya dosya yükleyerek ikonunu ücretsiz değiştirebilirsin.',
  );

  await interaction.editReply(
    v2Payload(
      buildInfoCard({
        title: '👑 Kişisel Özel Rolün Hazır!',
        description: lines.join('\n'),
        color: UI_COLORS.emerald,
      }),
    ),
  );
  void dispatchAuditLog(client, interaction.guildId, {
    title: '👑 Kişisel Özel Rol Oluşturuldu',
    description: `<@${interaction.user.id}> üyesi <@&${res.roleId}> (\`${name}\`) kişisel rolünü \`${res.paidPrice} ${ECONOMY_CONFIG.currencyName}\` karşılığında oluşturdu.`,
    color: UI_COLORS.purple,
  });
  return true;
}

export async function handleShopSelectMenu(
  interaction: StringSelectMenuInteraction,
): Promise<boolean> {
  if (
    interaction.customId !== 'magaza-buy:select' &&
    interaction.customId !== 'magaza-pub:color' &&
    interaction.customId !== 'magaza:toggle_autorenew'
  ) {
    return false;
  }

  if (!interaction.inGuild() || !interaction.guild || !interaction.guildId) return true;
  const selected = interaction.values[0];
  if (!selected) return true;

  if (interaction.customId === 'magaza:toggle_autorenew') {
    const client = interaction.client as VisoClient;
    const res = await client.shop.togglePurchaseAutoRenew(
      interaction.guildId,
      interaction.user.id,
      selected,
    );
    const card = await renderShopForUser(
      client,
      interaction.guildId,
      interaction.user.id,
      interaction.user.displayAvatarURL(),
      'inventory',
    );
    await interaction.update({ components: [card] });
    await interaction.followUp(
      v2Payload(
        buildInfoCard({
          title: res.ok
            ? res.autoRenew
              ? '🔄 Otomatik Yenileme Açıldı'
              : '⏸️ Otomatik Yenileme Kapatıldı'
            : '⚠️ İşlem Yapılamadı',
          description: res.message,
          color: res.ok ? UI_COLORS.emerald : UI_COLORS.amber,
        }),
        true,
      ),
    );
    return true;
  }

  const isPublic = interaction.customId === 'magaza-pub:color';
  await replyWithPurchaseOutcome(interaction, selected, { updatePersonalCard: !isPublic });
  return true;
}
