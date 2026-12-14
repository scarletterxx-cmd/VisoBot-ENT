import { escapeMarkdown, SlashCommandBuilder } from 'discord.js';
import type { VisoClient } from '../../client/VisoClient.js';
import type { SlashCommand } from '../../types/command.js';
import { buildInfoCard, UI_COLORS, v2Payload } from '../../utils/ui.js';
import { buildVoiceStatusCard } from '../../utils/voiceUi.js';

export const sesCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('ses')
    .setDescription('Ses kanalı süreni, ödül ilerlemeni ve canlı ses odalarını gösterir'),
  cooldown: 5,
  async execute(interaction) {
    if (!interaction.inGuild() || !interaction.guildId || !interaction.guild) {
      const card = buildInfoCard({
        title: '⚠️ Sunucu Gerekli',
        description: 'Bu komut sadece sunucular içinde kullanılabilir.',
        color: UI_COLORS.rose,
      });
      await interaction.reply(v2Payload(card, true));
      return;
    }

    const client = interaction.client as VisoClient;
    const [profile, settings, member] = await Promise.all([
      client.engagement.getProfile(interaction.guildId, interaction.user.id),
      client.engagement.getGuildSettings(interaction.guildId),
      interaction.guild.members.fetch(interaction.user.id),
    ]);

    const userStatusText = client.voiceActivity.describeMemberVoiceStatus(
      member,
      interaction.guild,
      settings,
    );
    const liveChannels = client.voiceActivity.getLiveVoiceChannels(interaction.guild);

    const card = buildVoiceStatusCard({
      userId: interaction.user.id,
      displayName: escapeMarkdown(interaction.user.displayName),
      profile,
      settings,
      userStatusText,
      liveChannels,
    });

    await interaction.reply(v2Payload(card));
  },
};

export default sesCommand;
