import { ChannelType, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import type { VisoClient } from '../../client/VisoClient.js';
import { ECONOMY_CONFIG } from '../../config/economy.js';
import type { SlashCommand } from '../../types/command.js';
import { buildInfoCard, buildRepConfigCard, UI_COLORS, v2Payload } from '../../utils/ui.js';

const HOUR_MS = 60 * 60 * 1000;

export const repAyarCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('rep-ayar')
    .setDescription('Sunucunun Rep ve Tatlı Saat ayarlarını özelleştirir')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub.setName('goruntule').setDescription('Mevcut sunucu Rep ve etkinlik ayarlarını gösterir'),
    )
    .addSubcommand((sub) =>
      sub
        .setName('bekleme')
        .setDescription('Rep verme bekleme sürelerini saat cinsinden ayarlar')
        .addIntegerOption((opt) =>
          opt
            .setName('genel_saat')
            .setDescription('Bir üyenin tekrar rep verebilmesi için bekleme süresi (saat)')
            .setMinValue(1)
            .setMaxValue(168)
            .setRequired(false),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('ayni_kisi_saat')
            .setDescription('Aynı kişiye tekrar rep verebilmek için bekleme süresi (saat)')
            .setMinValue(1)
            .setMaxValue(336)
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('odul')
        .setDescription('Rep ödülünü, yanıtla rep özelliğini ve tepki emojisini ayarlar')
        .addIntegerOption((opt) =>
          opt
            .setName('visopuan')
            .setDescription(`Rep başına kazanılacak ${ECONOMY_CONFIG.currencyName} miktarı`)
            .setMinValue(0)
            .setMaxValue(20)
            .setRequired(false),
        )
        .addBooleanOption((opt) =>
          opt
            .setName('yanitla_rep')
            .setDescription('Yanıtlayıp +1 / +rep / teşekkür yazarak rep verme aktif olsun mu?')
            .setRequired(false),
        )
        .addStringOption((opt) =>
          opt
            .setName('emoji')
            .setDescription('Yanıtla rep verildiğinde bırakılacak tepki emojisi')
            .setMaxLength(32)
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('kanal')
        .setDescription('Rep log kanalını ve Tatlı Saat durumunu ayarlar')
        .addChannelOption((opt) =>
          opt
            .setName('log_kanali')
            .setDescription('Rep işlemlerinin kaydedileceği metin kanalı')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
            .setRequired(false),
        )
        .addBooleanOption((opt) =>
          opt.setName('log_sifirla').setDescription('Rep log kanalını kaldır').setRequired(false),
        )
        .addBooleanOption((opt) =>
          opt
            .setName('happy_hour')
            .setDescription('Aynı dk içinde 3 kişi yazınca %8 şansla Tatlı Saat aktif olsun mu?')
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
      await interaction.reply(v2Payload(buildRepConfigCard(settings), true));
      return;
    }

    if (subcommand === 'bekleme') {
      const generalHours = interaction.options.getInteger('genel_saat');
      const targetHours = interaction.options.getInteger('ayni_kisi_saat');

      const updated = await client.engagement.updateGuildSettings(interaction.guildId, {
        ...(generalHours !== null ? { repGiverCooldownMs: generalHours * HOUR_MS } : {}),
        ...(targetHours !== null ? { repTargetCooldownMs: targetHours * HOUR_MS } : {}),
      });

      await interaction.reply(v2Payload(buildRepConfigCard(updated), true));
      return;
    }

    if (subcommand === 'odul') {
      const points = interaction.options.getInteger('visopuan');
      const replyRep = interaction.options.getBoolean('yanitla_rep');
      const emoji = interaction.options.getString('emoji')?.trim();

      const updated = await client.engagement.updateGuildSettings(interaction.guildId, {
        ...(points !== null ? { repRewardPoints: points } : {}),
        ...(replyRep !== null ? { replyRepEnabled: replyRep } : {}),
        ...(emoji && emoji.length > 0 ? { repReactionEmoji: emoji } : {}),
      });

      await interaction.reply(v2Payload(buildRepConfigCard(updated), true));
      return;
    }

    if (subcommand === 'kanal') {
      const channel = interaction.options.getChannel('log_kanali');
      const resetLog = interaction.options.getBoolean('log_sifirla') ?? false;
      const happyHour = interaction.options.getBoolean('happy_hour');

      const updated = await client.engagement.updateGuildSettings(interaction.guildId, {
        ...(resetLog ? { repLogChannelId: null } : channel ? { repLogChannelId: channel.id } : {}),
        ...(happyHour !== null ? { happyHourEnabled: happyHour } : {}),
      });

      await interaction.reply(v2Payload(buildRepConfigCard(updated), true));
    }
  },
};

export default repAyarCommand;
