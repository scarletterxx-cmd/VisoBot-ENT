import { ChannelType, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import type { VisoClient } from '../../client/VisoClient.js';
import { ECONOMY_CONFIG } from '../../config/economy.js';
import type { SlashCommand } from '../../types/command.js';
import { launchNumberGuessRound } from '../../utils/numberGuessDispatcher.js';
import { buildInfoCard, UI_COLORS, v2Payload } from '../../utils/ui.js';

export const etkinlikCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('etkinlik')
    .setDescription('Etkinlik sohbetinde VisoPuan kazandıran etkinlik başlatır')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName('sayi-tahmini')
        .setDescription('Etkinlik kanalında Sayı Tahmini turu başlatır')
        .addChannelOption((opt) =>
          opt
            .setName('kanal')
            .setDescription('Özel kanal seç (boşsa ayarlı etkinlik kanalı kullanılır)')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
            .setRequired(false),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('min')
            .setDescription('Minimum sayı')
            .setMinValue(0)
            .setMaxValue(10000)
            .setRequired(false),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('max')
            .setDescription('Maksimum sayı')
            .setMinValue(2)
            .setMaxValue(100000)
            .setRequired(false),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('odul')
            .setDescription(`Kazanan ödülü (${ECONOMY_CONFIG.currencyName})`)
            .setMinValue(1)
            .setMaxValue(500)
            .setRequired(false),
        ),
    ),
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
    const settings = await client.engagement.getGuildSettings(interaction.guildId);
    const chosenChannel = interaction.options.getChannel('kanal');
    const targetChannelId = chosenChannel?.id ?? settings.eventChannelId ?? interaction.channelId;

    const min = interaction.options.getInteger('min') ?? undefined;
    const max = interaction.options.getInteger('max') ?? undefined;
    const rewardPoints = interaction.options.getInteger('odul') ?? undefined;

    const result = await launchNumberGuessRound(client, interaction.guildId, targetChannelId, {
      ...(min !== undefined ? { min } : {}),
      ...(max !== undefined ? { max } : {}),
      ...(rewardPoints !== undefined ? { rewardPoints } : {}),
    });

    if (!result.ok) {
      const errCard = buildInfoCard({
        title: '❌ Etkinlik Başlatılamadı',
        description: result.message,
        color: UI_COLORS.rose,
      });
      await interaction.reply(v2Payload(errCard, true));
      return;
    }

    const okCard = buildInfoCard({
      title: '🎯 Sayı Tahmini Başlatıldı',
      description: `<#${result.channelId}> kanalında **${result.min}-${result.max}** aralığında **+${result.rewardPoints} ${ECONOMY_CONFIG.currencyName}** ödüllü sayı tahmini turu başlatıldı!`,
      color: UI_COLORS.emerald,
    });
    await interaction.reply(v2Payload(okCard, true));
  },
};

export default etkinlikCommand;
