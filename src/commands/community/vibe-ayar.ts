import { ChannelType, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import type { VisoClient } from '../../client/VisoClient.js';
import { ECONOMY_CONFIG } from '../../config/economy.js';
import type { SlashCommand } from '../../types/command.js';
import { buildVibeCheckConfigCard } from '../../utils/communitySocialUi.js';
import { buildInfoCard, UI_COLORS, v2Payload } from '../../utils/ui.js';

export const vibeAyarCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('vibe-ayar')
    .setDescription('Akşam Vibe Check (Ruh Hali Barometresi) ayarlarını yönetir')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub.setName('goruntule').setDescription('Mevcut Vibe Check ayarlarını gösterir'),
    )
    .addSubcommand((sub) =>
      sub
        .setName('ayarla')
        .setDescription('Vibe Check kanalı, gönderim saati ve katılım ödülünü ayarlar')
        .addChannelOption((opt) =>
          opt
            .setName('kanal')
            .setDescription('Her akşam Vibe Check kartının atılacağı kanal')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('saat')
            .setDescription('Gönderim saati (0-23, TR, varsayılan: 21)')
            .setMinValue(0)
            .setMaxValue(23),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('dakika')
            .setDescription('Gönderim dakikası (0-59, varsayılan: 30)')
            .setMinValue(0)
            .setMaxValue(59),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('odul')
            .setDescription(`Katılım ödülü (${ECONOMY_CONFIG.currencyName}, varsayılan: 3)`)
            .setMinValue(0)
            .setMaxValue(100),
        )
        .addBooleanOption((opt) =>
          opt.setName('aktif').setDescription('Otomatik akşam Vibe Check açık olsun mu?'),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('gonder')
        .setDescription('Bugünün Vibe Check barometresini hemen şimdi gönderir')
        .addChannelOption((opt) =>
          opt
            .setName('kanal')
            .setDescription('Gönderilecek kanal (boş bırakılırsa ayarlı kanal kullanılır)')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
        ),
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

    if (sub === 'goruntule') {
      const config = await client.vibeCheck.getConfig(interaction.guildId);
      await interaction.reply(v2Payload(buildVibeCheckConfigCard(config), true));
      return;
    }

    if (sub === 'ayarla') {
      const channel = interaction.options.getChannel('kanal');
      const hour = interaction.options.getInteger('saat');
      const minute = interaction.options.getInteger('dakika');
      const reward = interaction.options.getInteger('odul');
      const enabled = interaction.options.getBoolean('aktif');

      const updated = await client.vibeCheck.updateConfig(interaction.guildId, {
        ...(channel ? { channelId: channel.id } : {}),
        ...(hour !== null ? { hour } : {}),
        ...(minute !== null ? { minute } : {}),
        ...(reward !== null ? { rewardPoints: reward } : {}),
        ...(enabled !== null ? { enabled } : {}),
      });
      await interaction.reply(v2Payload(buildVibeCheckConfigCard(updated), true));
      return;
    }

    if (sub === 'gonder') {
      const channel = interaction.options.getChannel('kanal');
      const res = await client.vibeCheck.postDailyCard(client, interaction.guildId, {
        ...(channel ? { forceChannelId: channel.id } : {}),
      });
      await interaction.reply(
        v2Payload(
          buildInfoCard({
            title: res.ok ? '🌡️ Vibe Check Gönderildi!' : '❌ Gönderilemedi',
            description: res.message,
            color: res.ok ? UI_COLORS.emerald : UI_COLORS.rose,
          }),
          true,
        ),
      );
    }
  },
};

export default vibeAyarCommand;
