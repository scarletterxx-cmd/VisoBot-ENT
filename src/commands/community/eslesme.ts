import { SlashCommandBuilder } from 'discord.js';
import type { VisoClient } from '../../client/VisoClient.js';
import type { SlashCommand } from '../../types/command.js';
import { buildBlindBuddyCard } from '../../utils/communitySocialUi.js';
import { buildInfoCard, UI_COLORS, v2Payload } from '../../utils/ui.js';
import { resolveDisplayNames } from '../../utils/userNames.js';

export const eslesmeCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('eslesme')
    .setDescription('Haftalık Rastgele Eşleşme (Blind Buddy) panosunu açar'),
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
      client.blindBuddy.getConfig(interaction.guildId),
      client.blindBuddy.getWeekState(interaction.guildId),
    ]);
    const allIds = [...state.signupUserIds, ...state.pairs.flatMap((p) => p.memberIds)];
    const displayNames = await resolveDisplayNames(client, interaction.guild, allIds);
    const card = buildBlindBuddyCard({ config, state, displayNames });

    await interaction.reply(v2Payload(card));
  },
};

export default eslesmeCommand;
