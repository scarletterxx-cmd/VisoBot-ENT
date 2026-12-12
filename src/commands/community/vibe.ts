import { SlashCommandBuilder } from 'discord.js';
import type { VisoClient } from '../../client/VisoClient.js';
import type { SlashCommand } from '../../types/command.js';
import { buildVibeCheckCard } from '../../utils/communitySocialUi.js';
import { buildInfoCard, UI_COLORS, v2Payload } from '../../utils/ui.js';

export const vibeCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('vibe')
    .setDescription('Günün canlı Sunucu Ruh Hali Barometresini (Vibe Check) açar'),
  cooldown: 5,
  async execute(interaction) {
    if (!interaction.inGuild() || !interaction.guildId) {
      await interaction.reply(
        v2Payload(
          buildInfoCard({
            title: '⚠️ Sunucu Gerekli',
            description: 'Bu komut yalnızca sunucular içinde kullanılabilir.',
            color: UI_COLORS.rose,
          }),
          true,
        ),
      );
      return;
    }

    const client = interaction.client as VisoClient;
    const [config, state] = await Promise.all([
      client.vibeCheck.getConfig(interaction.guildId),
      client.vibeCheck.getDayState(interaction.guildId),
    ]);

    await interaction.reply(v2Payload(buildVibeCheckCard({ config, state })));
  },
};

export default vibeCommand;
