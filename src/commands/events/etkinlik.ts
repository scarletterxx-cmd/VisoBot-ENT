import { ChannelType, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import type { VisoClient } from '../../client/VisoClient.js';
import { ECONOMY_CONFIG } from '../../config/economy.js';
import type { SlashCommand } from '../../types/command.js';
import {
  launchNumberGuessRound,
  launchQuickEventRound,
  launchRandomEventRound,
} from '../../utils/numberGuessDispatcher.js';
import { buildInfoCard, UI_COLORS, v2Payload } from '../../utils/ui.js';

export const etkinlikCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('etkinlik')
    .setDescription('Etkinlik sohbetinde VisoPuan kazandıran etkinlikler başlatır')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName('sayı-tahmini')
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
            .setName('ödül')
            .setDescription(`Kazanan ödülü (${ECONOMY_CONFIG.currencyName})`)
            .setMinValue(1)
            .setMaxValue(500)
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('kelime')
        .setDescription('Karışık harflerden doğru kelimeyi bulma etkinliği başlatır')
        .addChannelOption((opt) =>
          opt
            .setName('kanal')
            .setDescription('Özel kanal seç (boşsa ayarlı etkinlik kanalı kullanılır)')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
            .setRequired(false),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('ödül')
            .setDescription(`Kazanan ödülü (${ECONOMY_CONFIG.currencyName})`)
            .setMinValue(1)
            .setMaxValue(500)
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('matematik')
        .setDescription('Hızlı zihinden işlem çözme etkinliği başlatır')
        .addChannelOption((opt) =>
          opt
            .setName('kanal')
            .setDescription('Özel kanal seç (boşsa ayarlı etkinlik kanalı kullanılır)')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
            .setRequired(false),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('ödül')
            .setDescription(`Kazanan ödülü (${ECONOMY_CONFIG.currencyName})`)
            .setMinValue(1)
            .setMaxValue(500)
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('bilgi')
        .setDescription('4 seçenekli butonlu bilgi yarışması başlatır')
        .addChannelOption((opt) =>
          opt
            .setName('kanal')
            .setDescription('Özel kanal seç (boşsa ayarlı etkinlik kanalı kullanılır)')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
            .setRequired(false),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('ödül')
            .setDescription(`Kazanan ödülü (${ECONOMY_CONFIG.currencyName})`)
            .setMinValue(1)
            .setMaxValue(500)
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('rastgele')
        .setDescription('Tüm etkinlik türlerinden rastgele birini başlatır')
        .addChannelOption((opt) =>
          opt
            .setName('kanal')
            .setDescription('Özel kanal seç (boşsa ayarlı etkinlik kanalı kullanılır)')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
            .setRequired(false),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('ödül')
            .setDescription(`Kazanan ödülü (${ECONOMY_CONFIG.currencyName})`)
            .setMinValue(1)
            .setMaxValue(500)
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub.setName('durdur').setDescription('Şu anda devam eden etkinliği iptal edip durdurur'),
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
    const subcommand = interaction.options.getSubcommand();
    const settings = await client.engagement.getGuildSettings(interaction.guildId);
    const chosenChannel = interaction.options.getChannel('kanal');
    const targetChannelId = chosenChannel?.id ?? settings.eventChannelId ?? interaction.channelId;
    const rewardPoints = interaction.options.getInteger('ödül') ?? undefined;

    if (subcommand === 'durdur') {
      const stoppedGuess = client.numberGuess.cancelRound(interaction.guildId);
      const stoppedQuick = client.quickEvents.cancelRound(interaction.guildId);

      if (!stoppedGuess && !stoppedQuick) {
        await interaction.reply(
          v2Payload(
            buildInfoCard({
              title: 'ℹ️ Aktif Etkinlik Yok',
              description: 'Şu anda devam eden bir etkinlik bulunmuyor.',
              color: UI_COLORS.amber,
            }),
            true,
          ),
        );
        return;
      }

      const stoppedChannelId = stoppedGuess?.channelId ?? stoppedQuick?.channelId;
      await interaction.reply(
        v2Payload(
          buildInfoCard({
            title: '🛑 Etkinlik Durduruldu',
            description: `<#${stoppedChannelId}> kanalındaki aktif etkinlik yönetici tarafından iptal edildi.`,
            color: UI_COLORS.emerald,
          }),
          true,
        ),
      );
      return;
    }

    if (subcommand === 'sayı-tahmini') {
      const min = interaction.options.getInteger('min') ?? undefined;
      const max = interaction.options.getInteger('max') ?? undefined;

      const result = await launchNumberGuessRound(client, interaction.guildId, targetChannelId, {
        ...(min !== undefined ? { min } : {}),
        ...(max !== undefined ? { max } : {}),
        ...(rewardPoints !== undefined ? { rewardPoints } : {}),
        mentionRole: false,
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
      return;
    }

    if (subcommand === 'rastgele') {
      const result = await launchRandomEventRound(client, interaction.guildId, targetChannelId, {
        ...(rewardPoints !== undefined ? { rewardPoints } : {}),
        mentionRole: false,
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
        title: '🎲 Rastgele Etkinlik Başlatıldı',
        description: `<#${result.channelId}> kanalında rastgele etkinlik başlatıldı!`,
        color: UI_COLORS.emerald,
      });
      await interaction.reply(v2Payload(okCard, true));
      return;
    }

    const eventType = subcommand as 'kelime' | 'matematik' | 'bilgi';
    const result = await launchQuickEventRound(
      client,
      interaction.guildId,
      targetChannelId,
      eventType,
      {
        ...(rewardPoints !== undefined ? { rewardPoints } : {}),
        mentionRole: false,
      },
    );

    if (!result.ok) {
      const errCard = buildInfoCard({
        title: '❌ Etkinlik Başlatılamadı',
        description: result.message,
        color: UI_COLORS.rose,
      });
      await interaction.reply(v2Payload(errCard, true));
      return;
    }

    const label =
      eventType === 'kelime'
        ? '🧩 Kelime Karıştırma'
        : eventType === 'matematik'
          ? '🧮 Hızlı Matematik'
          : '🧠 Bilgi Yarışması';

    const okCard = buildInfoCard({
      title: `${label} Başlatıldı`,
      description: `<#${result.channelId}> kanalında **+${result.round.rewardPoints} ${ECONOMY_CONFIG.currencyName}** ödüllü **${label}** turu başlatıldı!`,
      color: UI_COLORS.emerald,
    });
    await interaction.reply(v2Payload(okCard, true));
  },
};

export default etkinlikCommand;
