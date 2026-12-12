import { SlashCommandBuilder } from 'discord.js';
import type { VisoClient } from '../../client/VisoClient.js';
import { ECONOMY_CONFIG } from '../../config/economy.js';
import type { LeaderboardCategory } from '../../services/engagementService.js';
import type { SlashCommand } from '../../types/command.js';
import { buildInfoCard, buildLeaderboardCard, UI_COLORS, v2Payload } from '../../utils/ui.js';

export const siralamaCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('sıralama')
    .setDescription('Sunucudaki Rep, VisoPuan, Günlük Seri veya Ses Süresi tablosunu gösterir')
    .addStringOption((option) =>
      option
        .setName('kategori')
        .setDescription('Sıralama kategorisi')
        .setRequired(false)
        .addChoices(
          { name: '⭐ Rep', value: 'rep' },
          { name: `💎 ${ECONOMY_CONFIG.currencyName}`, value: 'visopuan' },
          { name: '🔥 Günlük Seri', value: 'seri' },
          { name: '🎙️ Ses Süresi', value: 'ses' },
        ),
    ),
  cooldown: 5,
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

    const category = (interaction.options.getString('kategori') ?? 'rep') as LeaderboardCategory;
    const client = interaction.client as VisoClient;
    const entries = await client.engagement.getLeaderboard(interaction.guildId, category, 10);
    const leaderAvatarUrl = entries[0]
      ? await client.users
          .fetch(entries[0].userId)
          .then((u) => u.displayAvatarURL())
          .catch(() => undefined)
      : undefined;
    const card = buildLeaderboardCard(category, entries, {
      leaderAvatarUrl,
      viewerUserId: interaction.user.id,
      guildName: interaction.guild?.name,
    });

    await interaction.reply(v2Payload(card));
  },
};

export default siralamaCommand;
