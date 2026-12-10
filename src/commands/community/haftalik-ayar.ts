import { ChannelType, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import type { VisoClient } from '../../client/VisoClient.js';
import { ECONOMY_CONFIG } from '../../config/economy.js';
import type { SlashCommand } from '../../types/command.js';
import { buildInfoCard, UI_COLORS, v2Payload } from '../../utils/ui.js';
import { buildWeeklyConfigCard } from '../../utils/weeklyUi.js';

export const haftalikAyarCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('haftalik-ayar')
    .setDescription('Haftanın Yıldızları duyuru kanalını, ödülünü ve rol etiketini yönetir')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub.setName('goruntule').setDescription('Mevcut Haftanın Yıldızları ayarlarını gösterir'),
    )
    .addSubcommand((sub) =>
      sub
        .setName('ayarla')
        .setDescription('Haftalık şampiyonluk duyuru kanalı ve ödülünü yapılandırır')
        .addBooleanOption((opt) =>
          opt
            .setName('durum')
            .setDescription('Otomatik Pazar 21:00 özeti açık/kapalı')
            .setRequired(false),
        )
        .addChannelOption((opt) =>
          opt
            .setName('kanal')
            .setDescription('Haftanın Yıldızları duyurusunun atılacağı metin kanalı')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
            .setRequired(false),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('odul')
            .setDescription(
              `Her kategorinin 1. şampiyonuna verilecek ${ECONOMY_CONFIG.currencyName} (varsayılan: 25)`,
            )
            .setMinValue(0)
            .setMaxValue(500)
            .setRequired(false),
        )
        .addRoleOption((opt) =>
          opt
            .setName('rol')
            .setDescription('Haftalık özet paylaşılırken etiketlenecek rol (opsiyonel)')
            .setRequired(false),
        )
        .addBooleanOption((opt) =>
          opt.setName('rol_sifirla').setDescription('Rol etiketini kaldır').setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('simdi-yayinla')
        .setDescription('Bu haftanın yıldızları kartını şimdi kanalda yayınlar')
        .addBooleanOption((opt) =>
          opt
            .setName('odul_dagit')
            .setDescription(
              'Kategori şampiyonlarına VisoPuan ödülü de dağıtılsın mı? (varsayılan: Hayır)',
            )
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
    const subcommand = interaction.options.getSubcommand();

    if (subcommand === 'goruntule') {
      const settings = await client.engagement.getGuildSettings(interaction.guildId);
      await interaction.reply(v2Payload(buildWeeklyConfigCard(settings), true));
      return;
    }

    if (subcommand === 'ayarla') {
      const enabled = interaction.options.getBoolean('durum');
      const channel = interaction.options.getChannel('kanal');
      const rewardPoints = interaction.options.getInteger('odul');
      const role = interaction.options.getRole('rol');
      const resetRole = interaction.options.getBoolean('rol_sifirla') ?? false;

      const updated = await client.engagement.updateGuildSettings(interaction.guildId, {
        ...(enabled !== null ? { weeklyEnabled: enabled } : {}),
        ...(channel ? { weeklyChannelId: channel.id } : {}),
        ...(rewardPoints !== null ? { weeklyRewardPoints: rewardPoints } : {}),
        ...(resetRole ? { weeklyRoleId: null } : role ? { weeklyRoleId: role.id } : {}),
      });

      await interaction.reply(v2Payload(buildWeeklyConfigCard(updated), true));
      return;
    }

    // subcommand === 'simdi-yayinla'
    const distributeRewards = interaction.options.getBoolean('odul_dagit') ?? false;
    const result = await client.weekly.publishSummary(client, interaction.guildId, {
      distributeRewards,
    });

    const card = buildInfoCard({
      title: result.ok ? '🏆 Haftanın Yıldızları Yayınlandı' : '❌ Yayınlanamadı',
      description: result.message,
      color: result.ok ? UI_COLORS.emerald : UI_COLORS.rose,
    });
    await interaction.reply(v2Payload(card, true));
  },
};

export default haftalikAyarCommand;
