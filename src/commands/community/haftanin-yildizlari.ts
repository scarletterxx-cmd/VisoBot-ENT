import { SlashCommandBuilder } from 'discord.js';
import type { VisoClient } from '../../client/VisoClient.js';
import type { SlashCommand } from '../../types/command.js';
import { buildInfoCard, UI_COLORS, v2Payload } from '../../utils/ui.js';
import { buildWeeklyChampionsCard } from '../../utils/weeklyUi.js';

export const haftaninYildizlariCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('haftanın-yıldızları')
    .setDescription('Bu haftanın Mesaj, Ses, Rep ve Etkinlik şampiyonluk tablosunu gösterir'),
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

    const client = interaction.client as VisoClient;
    const [settings, standings] = await Promise.all([
      client.engagement.getGuildSettings(interaction.guildId),
      client.weekly.getStandings(interaction.guildId),
    ]);

    const card = buildWeeklyChampionsCard({
      standings,
      rewardPoints: settings.weeklyRewardPoints,
      isFinalAnnouncement: false,
    });

    await interaction.reply({
      ...v2Payload(card),
      allowedMentions: { users: [] },
    });
  },
};

export default haftaninYildizlariCommand;
