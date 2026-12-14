import { ApplicationCommandType, ContextMenuCommandBuilder } from 'discord.js';
import type { VisoClient } from '../../client/VisoClient.js';
import type { UserContextCommand } from '../../types/command.js';
import { renderUserProfileCard } from '../../utils/profileBuilder.js';
import { buildInfoCard, UI_COLORS, v2Payload } from '../../utils/ui.js';

export const visoProfilContextCommand: UserContextCommand = {
  kind: 'user_context',
  data: new ContextMenuCommandBuilder()
    .setName('VisoProfil Gör')
    .setType(ApplicationCommandType.User),
  cooldown: 3,
  async execute(interaction) {
    if (!interaction.inGuild() || !interaction.guildId) {
      await interaction.reply(
        v2Payload(
          buildInfoCard({
            title: '⚠️ Sunucu Gerekli',
            description: 'Bu özellik yalnızca sunucular içinde kullanılabilir.',
            color: UI_COLORS.rose,
          }),
          true,
        ),
      );
      return;
    }

    const target = interaction.targetUser;
    if (target.bot) {
      await interaction.reply(
        v2Payload(
          buildInfoCard({
            title: '🤖 Profil Bulunamadı',
            description: 'Botların topluluk profili bulunmuyor.',
            color: UI_COLORS.rose,
          }),
          true,
        ),
      );
      return;
    }

    const client = interaction.client as VisoClient;
    const card = await renderUserProfileCard({
      client,
      guild: interaction.guild,
      guildId: interaction.guildId,
      targetUser: target,
      viewerUserId: interaction.user.id,
      activeTab: 'reps',
    });

    await interaction.reply(v2Payload(card, true));
  },
};

export default visoProfilContextCommand;
