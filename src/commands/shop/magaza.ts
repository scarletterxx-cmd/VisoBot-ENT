import { SlashCommandBuilder } from 'discord.js';
import type { VisoClient } from '../../client/VisoClient.js';
import type { SlashCommand } from '../../types/command.js';
import { buildShopCard, type ShopTab } from '../../utils/shopUi.js';
import { buildInfoCard, UI_COLORS, v2Payload } from '../../utils/ui.js';

export const magazaCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('mağaza')
    .setDescription('VisoPuan ile renk rolleri, Visored Star ve ana sohbet yetkileri satın al')
    .addStringOption((opt) =>
      opt
        .setName('kategori')
        .setDescription('Açılacak mağaza sekmesi')
        .addChoices(
          { name: '🌟 Özel Roller & Ana Sohbet Yetkileri', value: 'perks' },
          { name: '🎨 Renk Rolleri', value: 'color' },
          { name: '🎒 Envanterim', value: 'inventory' },
        )
        .setRequired(false),
    ),
  cooldown: 3,
  async execute(interaction) {
    if (!interaction.inGuild() || !interaction.guildId) {
      const card = buildInfoCard({
        title: '⚠️ Sunucu Gerekli',
        description: 'Bu komut sadece sunucular içinde kullanılabilir.',
        color: UI_COLORS.rose,
      });
      await interaction.reply(v2Payload(card, true));
      return;
    }

    const client = interaction.client as VisoClient;
    const activeTab = (interaction.options.getString('kategori') ?? 'perks') as ShopTab;
    const [profile, settings, items, activePurchases] = await Promise.all([
      client.engagement.getProfile(interaction.guildId, interaction.user.id),
      client.engagement.getGuildSettings(interaction.guildId),
      client.shop.getItems(interaction.guildId),
      client.shop.getActivePurchases(interaction.guildId, interaction.user.id),
    ]);

    const card = buildShopCard({
      userId: interaction.user.id,
      avatarUrl: interaction.user.displayAvatarURL(),
      visoPoints: profile.visoPoints,
      items,
      activePurchases,
      mainChatChannelId: settings.mainChatChannelId,
      activeTab,
      settings,
    });

    await interaction.reply(v2Payload(card, true));
  },
};

export default magazaCommand;
