import { ChannelType, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import type { VisoClient } from '../../client/VisoClient.js';
import { ECONOMY_CONFIG } from '../../config/economy.js';
import type { SlashCommand } from '../../types/command.js';
import { buildInfoCard, UI_COLORS, v2Payload } from '../../utils/ui.js';
import { buildVoiceConfigCard } from '../../utils/voiceUi.js';

export const sesAyarCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('ses-ayar')
    .setDescription('Sunucunun ses aktifliği ve Ses Happy Hour ayarlarını yönetir')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub.setName('görüntüle').setDescription('Mevcut ses aktivitesi ayarlarını gösterir'),
    )
    .addSubcommand((sub) =>
      sub
        .setName('ödül')
        .setDescription('Ses kanalı aktiflik ödülünü ve kurallarını ayarlar')
        .addBooleanOption((opt) =>
          opt.setName('durum').setDescription('Ses aktifliği ödülü açık/kapalı').setRequired(false),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('dakika')
            .setDescription('Kaç aktif dakikada bir ödül verilsin? (varsayılan: 15)')
            .setMinValue(1)
            .setMaxValue(120)
            .setRequired(false),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('visopuan')
            .setDescription(`Verilecek ${ECONOMY_CONFIG.currencyName} miktarı (varsayılan: 2)`)
            .setMinValue(0)
            .setMaxValue(50)
            .setRequired(false),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('min_kişi')
            .setDescription(
              'Sürenin işlemesi için kanalda gereken minimum aktif üye (varsayılan: 2)',
            )
            .setMinValue(1)
            .setMaxValue(20)
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('happy-hour')
        .setDescription('Ses Happy Hour canlılık etkinliği ayarlarını özelleştirir')
        .addBooleanOption((opt) =>
          opt.setName('durum').setDescription('Ses Happy Hour açık/kapalı').setRequired(false),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('kişi_sayısı')
            .setDescription('Başlaması için gereken aktif üye sayısı (varsayılan: 4)')
            .setMinValue(2)
            .setMaxValue(50)
            .setRequired(false),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('ödül')
            .setDescription(`Katılımcı başına ${ECONOMY_CONFIG.currencyName} ödülü (varsayılan: 5)`)
            .setMinValue(1)
            .setMaxValue(50)
            .setRequired(false),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('şans')
            .setDescription('Her saat başı (xx:00) başlama ihtimali yüzdesi (varsayılan: 30)')
            .setMinValue(1)
            .setMaxValue(100)
            .setRequired(false),
        )
        .addBooleanOption((opt) =>
          opt
            .setName('etiket')
            .setDescription('Ses Happy Hour bitince kazananlar etiketlensin (ping) mi?')
            .setRequired(false),
        )
        .addChannelOption((opt) =>
          opt
            .setName('duyuru_kanalı')
            .setDescription('Ses Happy Hour duyurularının yapılacağı metin kanalı')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
            .setRequired(false),
        )
        .addBooleanOption((opt) =>
          opt
            .setName('kanal_sıfırla')
            .setDescription('Özel duyuru kanalını temizle')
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

    if (subcommand === 'görüntüle') {
      const settings = await client.engagement.getGuildSettings(interaction.guildId);
      await interaction.reply(v2Payload(buildVoiceConfigCard(settings), true));
      return;
    }

    if (subcommand === 'ödül') {
      const enabled = interaction.options.getBoolean('durum');
      const minutes = interaction.options.getInteger('dakika');
      const points = interaction.options.getInteger('visopuan');
      const minMembers = interaction.options.getInteger('min_kişi');

      const updated = await client.engagement.updateGuildSettings(interaction.guildId, {
        ...(enabled !== null ? { voiceActivityEnabled: enabled } : {}),
        ...(minutes !== null ? { voiceIntervalMinutes: minutes } : {}),
        ...(points !== null ? { voiceRewardPoints: points } : {}),
        ...(minMembers !== null ? { voiceMinMembers: minMembers } : {}),
      });

      await interaction.reply(v2Payload(buildVoiceConfigCard(updated), true));
      return;
    }

    if (subcommand === 'happy-hour') {
      const enabled = interaction.options.getBoolean('durum');
      const triggerUsers = interaction.options.getInteger('kişi_sayısı');
      const rewardPoints = interaction.options.getInteger('ödül');
      const chancePercent = interaction.options.getInteger('şans');
      const mentionUsers = interaction.options.getBoolean('etiket');
      const channel = interaction.options.getChannel('duyuru_kanalı');
      const resetChannel = interaction.options.getBoolean('kanal_sıfırla') ?? false;

      const updated = await client.engagement.updateGuildSettings(interaction.guildId, {
        ...(enabled !== null ? { voiceHappyHourEnabled: enabled } : {}),
        ...(triggerUsers !== null ? { voiceHappyHourTriggerUsers: triggerUsers } : {}),
        ...(rewardPoints !== null ? { voiceHappyHourRewardPoints: rewardPoints } : {}),
        ...(chancePercent !== null ? { voiceHappyHourChancePercent: chancePercent } : {}),
        ...(mentionUsers !== null ? { voiceHappyHourMentionUsers: mentionUsers } : {}),
        ...(resetChannel
          ? { voiceAnnounceChannelId: null }
          : channel
            ? { voiceAnnounceChannelId: channel.id }
            : {}),
      });

      await interaction.reply(v2Payload(buildVoiceConfigCard(updated), true));
    }
  },
};

export default sesAyarCommand;
