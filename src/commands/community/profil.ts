import { SlashCommandBuilder } from 'discord.js';
import type { VisoClient } from '../../client/VisoClient.js';
import type { SlashCommand } from '../../types/command.js';
import { renderUserProfileCard } from '../../utils/profileBuilder.js';
import { buildInfoCard, UI_COLORS, v2Payload } from '../../utils/ui.js';

export const profilCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('profil')
    .setDescription('Bir üyenin Rep, VisoPuan, rozet ve günlük seri profilini gösterir')
    .addUserOption((option) =>
      option.setName('kullanıcı').setDescription('Profili görüntülenecek üye').setRequired(false),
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

    const target = interaction.options.getUser('kullanıcı') ?? interaction.user;
    if (target.bot) {
      const card = buildInfoCard({
        title: '🤖 Profil Bulunamadı',
        description: 'Botların topluluk profili bulunmuyor.',
        color: UI_COLORS.rose,
      });
      await interaction.reply(v2Payload(card, true));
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

    await interaction.reply(v2Payload(card));
  },
};

export default profilCommand;
