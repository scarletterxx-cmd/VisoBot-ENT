import { SlashCommandBuilder } from 'discord.js';
import type { VisoClient } from '../../client/VisoClient.js';
import type { SlashCommand } from '../../types/command.js';
import { formatDurationTr } from '../../utils/time.js';
import { buildDailyCard, buildInfoCard, UI_COLORS, v2Payload } from '../../utils/ui.js';

export const gunlukCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('gunluk')
    .setDescription('Günlük serini devam ettir ve +5 VisoPuan kazan'),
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
    const result = await client.engagement.claimDaily(interaction.guildId, interaction.user.id);

    if (!result.ok) {
      const remaining = formatDurationTr(result.remainingMs);
      const card = buildInfoCard({
        title: '⏳ Bugünkü Ödül Alındı',
        description: [
          `Bugünkü **+5 VisoPuan** ödülünü zaten aldın!`,
          `> 🔥 **Mevcut Serin:** \`${result.streakCount} gün\``,
          `> 🕒 **Sonraki Ödül:** \`${remaining}\``,
        ].join('\n'),
        color: UI_COLORS.amber,
      });
      await interaction.reply(v2Payload(card, true));
      return;
    }

    const card = buildDailyCard({
      userId: interaction.user.id,
      avatarUrl: interaction.user.displayAvatarURL(),
      basePoints: result.basePoints,
      milestoneBonus: result.milestoneBonus,
      totalAwarded: result.totalAwarded,
      newStreak: result.newStreak,
      bestStreak: result.bestStreak,
      totalVisoPoints: result.totalVisoPoints,
    });

    await interaction.reply(v2Payload(card));
  },
};

export default gunlukCommand;
