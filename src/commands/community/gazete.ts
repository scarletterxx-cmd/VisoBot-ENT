import { SlashCommandBuilder } from 'discord.js';
import type { VisoClient } from '../../client/VisoClient.js';
import type { SlashCommand } from '../../types/command.js';
import { buildGazetteEditionCard } from '../../utils/gazetteUi.js';
import { buildInfoCard, UI_COLORS, v2Payload } from '../../utils/ui.js';

export const gazeteCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('gazete')
    .setDescription('Bu haftanın canlı VisoGazete sunucu magazin baskısını görüntüler'),
  cooldown: 5,
  async execute(interaction) {
    if (!interaction.inGuild() || !interaction.guildId) {
      const card = buildInfoCard({
        title: '⚠️ Sunucu Gerekli',
        description: 'Bu komut yalnızca sunucular içinde kullanılabilir.',
        color: UI_COLORS.rose,
      });
      await interaction.reply(v2Payload(card, true));
      return;
    }

    const client = interaction.client as VisoClient;
    const edition = await client.gazette.buildEdition(interaction.guildId);
    const card = buildGazetteEditionCard({ edition, isPreview: true });

    await interaction.reply({
      ...v2Payload(card),
      allowedMentions: { users: [], roles: [] },
    });
  },
};

export default gazeteCommand;
