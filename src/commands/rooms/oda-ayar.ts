import { ChannelType, PermissionFlagsBits, SlashCommandBuilder, type Guild } from 'discord.js';
import type { VisoClient } from '../../client/VisoClient.js';
import { ECONOMY_CONFIG } from '../../config/economy.js';
import type { GuildSettings } from '../../services/engagementService.js';
import type { SlashCommand } from '../../types/command.js';
import { logger } from '../../utils/logger.js';
import { buildRoomConfigCard, buildRoomInfoGuideCard } from '../../utils/roomUi.js';
import { buildInfoCard, UI_COLORS, v2Payload } from '../../utils/ui.js';

async function refreshPostedInfoMessage(guild: Guild, settings: GuildSettings): Promise<void> {
  if (!settings.roomInfoChannelId || !settings.roomInfoMessageId) return;
  try {
    const channel = await guild.channels.fetch(settings.roomInfoChannelId).catch(() => null);
    if (!channel || !channel.isTextBased()) return;
    const msg = await channel.messages.fetch(settings.roomInfoMessageId).catch(() => null);
    if (!msg) return;
    await msg.edit({
      components: [buildRoomInfoGuideCard(settings, guild.iconURL() ?? undefined)],
    });
  } catch (err) {
    logger.debug({ err, guildId: guild.id }, 'Could not refresh room info guide message');
  }
}

export const odaAyarCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('oda-ayar')
    .setDescription('Özel oda sisteminin kategori, fiyat ve bilgilendirme kanalını ayarlar')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub.setName('goruntule').setDescription('Mevcut özel oda ayarlarını gösterir'),
    )
    .addSubcommand((sub) =>
      sub
        .setName('kategori')
        .setDescription('Özel odaların oluşturulacağı kategoriyi ayarlar')
        .addChannelOption((opt) =>
          opt
            .setName('kategori')
            .setDescription('Özel oda kategorisi')
            .addChannelTypes(ChannelType.GuildCategory)
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('fiyat')
        .setDescription('Minimum rep şartını ve 1/7/30 günlük VisoPuan fiyatlarını ayarlar')
        .addIntegerOption((opt) =>
          opt
            .setName('min_rep')
            .setDescription('Oda açmak için gereken minimum Rep (harcanmaz)')
            .setMinValue(0)
            .setMaxValue(1000)
            .setRequired(false),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('fiyat_1_gun')
            .setDescription(`1 günlük oda fiyatı (${ECONOMY_CONFIG.currencyName})`)
            .setMinValue(1)
            .setMaxValue(100000)
            .setRequired(false),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('fiyat_7_gun')
            .setDescription(`7 günlük oda fiyatı (${ECONOMY_CONFIG.currencyName})`)
            .setMinValue(1)
            .setMaxValue(100000)
            .setRequired(false),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('fiyat_30_gun')
            .setDescription(`30 günlük oda fiyatı (${ECONOMY_CONFIG.currencyName})`)
            .setMinValue(1)
            .setMaxValue(500000)
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('bilgilendirme')
        .setDescription('Seçilen kanala interaktif Özel Oda Bilgilendirme kartını gönderir')
        .addChannelOption((opt) =>
          opt
            .setName('kanal')
            .setDescription('Bilgilendirme mesajının atılacağı kanal')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
            .setRequired(true),
        ),
    ),
  cooldown: 3,
  async execute(interaction) {
    if (!interaction.inGuild() || !interaction.guild || !interaction.guildId) {
      const card = buildInfoCard({
        title: '⚠️ Sunucu Gerekli',
        description: 'Bu komut sadece sunucular içinde kullanılabilir.',
        color: UI_COLORS.rose,
      });
      await interaction.reply(v2Payload(card, true));
      return;
    }

    const client = interaction.client as VisoClient;
    const sub = interaction.options.getSubcommand();

    if (sub === 'goruntule') {
      const settings = await client.engagement.getGuildSettings(interaction.guildId);
      await interaction.reply(v2Payload(buildRoomConfigCard(settings), true));
      return;
    }

    if (sub === 'kategori') {
      const category = interaction.options.getChannel('kategori', true);
      const updated = await client.engagement.updateGuildSettings(interaction.guildId, {
        roomCategoryId: category.id,
      });
      await interaction.reply(v2Payload(buildRoomConfigCard(updated), true));
      return;
    }

    if (sub === 'fiyat') {
      const minRep = interaction.options.getInteger('min_rep');
      const p1 = interaction.options.getInteger('fiyat_1_gun');
      const p7 = interaction.options.getInteger('fiyat_7_gun');
      const p30 = interaction.options.getInteger('fiyat_30_gun');

      const updated = await client.engagement.updateGuildSettings(interaction.guildId, {
        ...(minRep !== null ? { roomMinRep: minRep } : {}),
        ...(p1 !== null ? { roomPrice1d: p1 } : {}),
        ...(p7 !== null ? { roomPrice7d: p7 } : {}),
        ...(p30 !== null ? { roomPrice30d: p30 } : {}),
      });
      await refreshPostedInfoMessage(interaction.guild, updated);
      await interaction.reply(v2Payload(buildRoomConfigCard(updated), true));
      return;
    }

    if (sub === 'bilgilendirme') {
      const channel = interaction.options.getChannel('kanal', true);
      const fetched = await interaction.guild.channels.fetch(channel.id).catch(() => null);
      if (!fetched || !fetched.isTextBased() || !('send' in fetched)) {
        const card = buildInfoCard({
          title: '⚠️ Kanal Uygun Değil',
          description: 'Seçilen kanala mesaj gönderilemiyor.',
          color: UI_COLORS.rose,
        });
        await interaction.reply(v2Payload(card, true));
        return;
      }

      const settings = await client.engagement.getGuildSettings(interaction.guildId);
      const guideCard = buildRoomInfoGuideCard(settings, interaction.guild.iconURL() ?? undefined);

      try {
        const sent = await fetched.send(v2Payload(guideCard));
        await client.engagement.updateGuildSettings(interaction.guildId, {
          roomInfoChannelId: fetched.id,
          roomInfoMessageId: sent.id,
        });

        const okCard = buildInfoCard({
          title: '✅ Bilgilendirme Mesajı Gönderildi',
          description: `<#${fetched.id}> kanalına interaktif **Özel Ses Odaları Rehberi** gönderildi!\n[Mesaja Git](${sent.url})`,
          color: UI_COLORS.emerald,
        });
        await interaction.reply(v2Payload(okCard, true));
      } catch (err) {
        logger.warn({ err, channelId: fetched.id }, 'Failed to post room info message');
        const errCard = buildInfoCard({
          title: '❌ Mesaj Gönderilemedi',
          description: `<#${fetched.id}> kanalına mesaj göndermek için botun **Kanalları Görüntüle**, **Mesaj Gönder** ve **Bağlantı Yerleştir** yetkilerini kontrol et.`,
          color: UI_COLORS.rose,
        });
        await interaction.reply(v2Payload(errCard, true));
      }
    }
  },
};

export default odaAyarCommand;
