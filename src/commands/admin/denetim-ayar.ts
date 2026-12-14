import { ChannelType, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import type { VisoClient } from '../../client/VisoClient.js';
import type { SlashCommand } from '../../types/command.js';
import { dispatchAuditLog } from '../../utils/auditLog.js';
import { buildInfoCard, UI_COLORS, v2Payload } from '../../utils/ui.js';

export const denetimAyarCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('denetim-ayar')
    .setDescription('Yönetici birleşik ekonomi ve denetim log kanalını yapılandırır')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub.setName('görüntüle').setDescription('Mevcut denetim log kanalı ayarını gösterir'),
    )
    .addSubcommand((sub) =>
      sub
        .setName('kanal')
        .setDescription('Ekonomi, mağaza, özel oda ve yönetim loglarının düşeceği kanalı seçer')
        .addChannelOption((opt) =>
          opt
            .setName('kanal')
            .setDescription('Denetim log kanalı (yalnızca yöneticilere açık önerilir)')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub.setName('kapat').setDescription('Birleşik denetim log kanalını devre dışı bırakır'),
    ),
  cooldown: 3,
  async execute(interaction) {
    if (!interaction.inGuild() || !interaction.guildId) {
      await interaction.reply(
        v2Payload(
          buildInfoCard({
            title: '⚠️ Sunucu Gerekli',
            description: 'Bu komut yalnızca sunucular içinde kullanılabilir.',
            color: UI_COLORS.rose,
          }),
          true,
        ),
      );
      return;
    }

    const client = interaction.client as VisoClient;
    const sub = interaction.options.getSubcommand();

    if (sub === 'görüntüle') {
      const settings = await client.engagement.getGuildSettings(interaction.guildId);
      const chText = settings.auditLogChannelId
        ? `<#${settings.auditLogChannelId}>`
        : '`Ayarlı değil (/denetim-ayar kanal)`';

      await interaction.reply(
        v2Payload(
          buildInfoCard({
            title: '🛡️ Birleşik Denetim & Ekonomi Logu',
            description: [
              `> 📋 **Log Kanalı:** ${chText}`,
              '',
              '**Kaydedilen Olaylar:**',
              '• 🛒 Mağaza satın alımları, otomatik yenilemeler ve kampanyalar',
              '• 👑 Kişisel özel rol oluşturma ve silme işlemleri',
              '• 🎙️ Özel oda açma, süre uzatma, devir ve silme işlemleri',
              '• 🗞️ VisoGazete arşiv baskıları',
            ].join('\n'),
            color: settings.auditLogChannelId ? UI_COLORS.emerald : UI_COLORS.amber,
            footer: 'Ayarlamak için /denetim-ayar kanal · Kapatmak için /denetim-ayar kapat',
          }),
          true,
        ),
      );
      return;
    }

    if (sub === 'kanal') {
      const channel = interaction.options.getChannel('kanal', true);
      await client.engagement.updateGuildSettings(interaction.guildId, {
        auditLogChannelId: channel.id,
      });

      await dispatchAuditLog(client, interaction.guildId, {
        title: '🛡️ Denetim Logu Aktif Edildi',
        description: `<@${interaction.user.id}> tarafından birleşik denetim ve ekonomi log kanalı <#${channel.id}> olarak ayarlandı.`,
        color: UI_COLORS.emerald,
      });

      await interaction.reply(
        v2Payload(
          buildInfoCard({
            title: '✅ Denetim Log Kanalı Ayarlandı',
            description: `Tüm mağaza, özel oda ve yönetim logları artık <#${channel.id}> kanalına sessizce kaydedilecek.`,
            color: UI_COLORS.emerald,
          }),
          true,
        ),
      );
      return;
    }

    await client.engagement.updateGuildSettings(interaction.guildId, {
      auditLogChannelId: null,
    });
    await interaction.reply(
      v2Payload(
        buildInfoCard({
          title: '⏸️ Denetim Logu Kapatıldı',
          description: 'Birleşik denetim ve ekonomi log kanalı devre dışı bırakıldı.',
          color: UI_COLORS.amber,
        }),
        true,
      ),
    );
  },
};

export default denetimAyarCommand;
