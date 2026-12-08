import type { ButtonInteraction, StringSelectMenuInteraction } from 'discord.js';
import type { VisoClient } from '../client/VisoClient.js';
import { ECONOMY_CONFIG } from '../config/economy.js';
import { buildShopCard, type ShopTab } from '../utils/shopUi.js';
import { buildInfoCard, UI_COLORS, v2Payload } from '../utils/ui.js';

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
    await interaction.deferReply({
      ...v2Payload(buildInfoCard({ title: '⏳ İşleniyor...', description: 'Lütfen bekle.' }), true),
    });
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
      await interaction.editReply({ components: [errCard] });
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
    await interaction.editReply({ components: [card] });
  }

  const expiryText =
    res.purchase.expiresAt === null
      ? '**Kalıcı** olarak hesabına tanımlandı!'
      : `<t:${Math.floor(res.purchase.expiresAt / 1000)}:R> tarihine kadar aktif edildi!`;

  const okCard = buildInfoCard({
    title: res.extended ? '⏳ Süre Uzatıldı!' : '✅ Satın Alma Başarılı!',
    description: [
      `${res.item.emoji} **${res.item.name}** ${expiryText}`,
      `> 💎 **Harcanan:** \`${res.item.price} ${ECONOMY_CONFIG.currencyName}\`  •  **Kalan Bakiye:** \`${res.newBalance} ${ECONOMY_CONFIG.currencyName}\``,
    ].join('\n'),
    color: UI_COLORS.emerald,
  });

  if (options?.updatePersonalCard) {
    await interaction.followUp(v2Payload(okCard, true));
  } else {
    await interaction.editReply({ components: [okCard] });
  }
}

export async function handleShopButton(interaction: ButtonInteraction): Promise<boolean> {
  const [namespace, action, arg] = interaction.customId.split(':');
  if (namespace !== 'magaza' && namespace !== 'magaza-buy' && namespace !== 'magaza-pub') {
    return false;
  }

  if (!interaction.inGuild() || !interaction.guild || !interaction.guildId) return true;
  const client = interaction.client as VisoClient;

  // Public permanent showcase actions (always reply ephemerally, never mutate the public message)
  if (namespace === 'magaza-pub') {
    if (action === 'buy' && arg) {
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
    await replyWithPurchaseOutcome(interaction, arg, { updatePersonalCard: true });
    return true;
  }

  return true;
}

export async function handleShopSelectMenu(
  interaction: StringSelectMenuInteraction,
): Promise<boolean> {
  if (interaction.customId !== 'magaza-buy:select' && interaction.customId !== 'magaza-pub:color') {
    return false;
  }

  if (!interaction.inGuild() || !interaction.guild || !interaction.guildId) return true;
  const itemKey = interaction.values[0];
  if (!itemKey) return true;

  const isPublic = interaction.customId === 'magaza-pub:color';
  await replyWithPurchaseOutcome(interaction, itemKey, { updatePersonalCard: !isPublic });
  return true;
}
