import { ChannelType, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import type { VisoClient } from '../../client/VisoClient.js';
import { ECONOMY_CONFIG } from '../../config/economy.js';
import type { SlashCommand } from '../../types/command.js';
import { buildStarboardConfigCard } from '../../utils/starboardUi.js';
import { buildInfoCard, UI_COLORS, v2Payload } from '../../utils/ui.js';

export const starboardAyarCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('starboard-ayar')
    .setDescription('Starboard (Efsane Anlar) kanalını, tepki eşiğini ve ödülünü yönetir')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub.setName('goruntule').setDescription('Mevcut Starboard ayarlarını gösterir'),
    )
    .addSubcommand((sub) =>
      sub
        .setName('ayarla')
        .setDescription('Starboard kanalını, eşiğini, emojisini ve VisoPuan ödülünü ayarlar')
        .addBooleanOption((opt) =>
          opt.setName('durum').setDescription('Starboard açık/kapalı').setRequired(false),
        )
        .addChannelOption((opt) =>
          opt
            .setName('kanal')
            .setDescription('Efsane mesajların gönderileceği Starboard kanalı')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
            .setRequired(false),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('esik')
            .setDescription('Starboarda düşmek için gereken minimum tepki sayısı (varsayılan: 5)')
            .setMinValue(1)
            .setMaxValue(50)
            .setRequired(false),
        )
        .addStringOption((opt) =>
          opt
            .setName('emoji')
            .setDescription('Takip edilecek tepki emojisi (varsayılan: ⭐)')
            .setMaxLength(64)
            .setRequired(false),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('odul')
            .setDescription(
              `Mesaj sahibine verilecek ${ECONOMY_CONFIG.currencyName} ödülü (varsayılan: 5)`,
            )
            .setMinValue(0)
            .setMaxValue(100)
            .setRequired(false),
        ),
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

    const client = interaction.client as VisoClient;
    const subcommand = interaction.options.getSubcommand();

    if (subcommand === 'goruntule') {
      const settings = await client.engagement.getGuildSettings(interaction.guildId);
      await interaction.reply(v2Payload(buildStarboardConfigCard(settings), true));
      return;
    }

    const enabled = interaction.options.getBoolean('durum');
    const channel = interaction.options.getChannel('kanal');
    const threshold = interaction.options.getInteger('esik');
    const emoji = interaction.options.getString('emoji')?.trim();
    const rewardPoints = interaction.options.getInteger('odul');

    const updated = await client.engagement.updateGuildSettings(interaction.guildId, {
      ...(enabled !== null ? { starboardEnabled: enabled } : {}),
      ...(channel ? { starboardChannelId: channel.id } : {}),
      ...(threshold !== null ? { starboardThreshold: threshold } : {}),
      ...(emoji && emoji.length > 0 ? { starboardEmoji: emoji } : {}),
      ...(rewardPoints !== null ? { starboardRewardPoints: rewardPoints } : {}),
    });

    await interaction.reply(v2Payload(buildStarboardConfigCard(updated), true));
  },
};

export default starboardAyarCommand;
