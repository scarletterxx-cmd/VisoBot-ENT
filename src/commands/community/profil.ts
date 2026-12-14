import { SlashCommandBuilder } from 'discord.js';
import type { VisoClient } from '../../client/VisoClient.js';
import type { SlashCommand } from '../../types/command.js';
import { buildInfoCard, buildProfileCard, UI_COLORS, v2Payload } from '../../utils/ui.js';
import { resolveDisplayNames } from '../../utils/userNames.js';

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
    const [profile, recentReps, recentTransactions, tagCounts, settings] = await Promise.all([
      client.engagement.getProfile(interaction.guildId, target.id),
      client.engagement.getRecentRepLogs(interaction.guildId, target.id, 5),
      client.engagement.getRecentPointTransactions(interaction.guildId, target.id, 6),
      client.engagement.getRepTagCounts(interaction.guildId, target.id),
      client.engagement.getGuildSettings(interaction.guildId),
    ]);

    const txGiverIds = recentTransactions
      .filter((tx) => tx.reason.startsWith('rep_received:'))
      .map((tx) => tx.reason.slice('rep_received:'.length));

    const displayNames = await resolveDisplayNames(client, interaction.guild, [
      ...recentReps.map((r) => r.fromUserId),
      ...txGiverIds,
    ]);

    let repCooldownInfo: string | undefined;
    if (target.id === interaction.user.id) {
      const readyAt = profile.lastRepGivenAt
        ? profile.lastRepGivenAt + settings.repGiverCooldownMs
        : 0;
      repCooldownInfo =
        readyAt <= Date.now()
          ? '✅ Hazır! (`/rep` veya `+1`)'
          : `⏳ <t:${Math.floor(readyAt / 1000)}:R>`;
    }

    const card = buildProfileCard({
      username: target.displayName,
      avatarUrl: target.displayAvatarURL(),
      profile,
      recentReps,
      recentTransactions,
      tagCounts,
      activeTab: 'reps',
      displayNames,
      ...(repCooldownInfo ? { repCooldownInfo } : {}),
    });

    await interaction.reply(v2Payload(card));
  },
};

export default profilCommand;
