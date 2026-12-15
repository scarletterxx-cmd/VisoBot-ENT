import { ChannelType, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import type { VisoClient } from '../../client/VisoClient.js';
import { ECONOMY_CONFIG } from '../../config/economy.js';
import type { SlashCommand } from '../../types/command.js';
import { buildInfoCard, UI_COLORS, v2Payload } from '../../utils/ui.js';
import { buildWordleConfigCard } from '../../utils/wordleUi.js';

export const wordleAyarCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('wordle-ayar')
    .setDescription('Günlük Türkçe Wordle kanal, saat ve ödül ayarlarını yönetir')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub.setName('görüntüle').setDescription('Mevcut Wordle ayarlarını gösterir'),
    )
    .addSubcommand((sub) =>
      sub
        .setName('ayarla')
        .setDescription('Günlük Wordle kanalını, gönderim saatini ve taban ödülünü ayarlar')
        .addChannelOption((opt) =>
          opt
            .setName('kanal')
            .setDescription('Günlük Wordle kartının atılacağı kanal')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('saat')
            .setDescription('Otomatik gönderim saati (0-23 TR, varsayılan: 9)')
            .setMinValue(0)
            .setMaxValue(23),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('ödül')
            .setDescription(`Taban çözüm ödülü (${ECONOMY_CONFIG.currencyName}, varsayılan: 10)`)
            .setMinValue(0)
            .setMaxValue(100),
        )
        .addBooleanOption((opt) =>
          opt.setName('aktif').setDescription('Otomatik günlük Wordle gönderimi açık olsun mu?'),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('gönder')
        .setDescription('Bugünün Wordle kartını hemen şimdi gönderir')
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

    if (sub === 'görüntüle') {
      const config = await client.wordle.getConfig(interaction.guildId);
      await interaction.reply(v2Payload(buildWordleConfigCard(config), true));
      return;
    }

    if (sub === 'ayarla') {
      const channel = interaction.options.getChannel('kanal');
      const hour = interaction.options.getInteger('saat');
      const reward = interaction.options.getInteger('ödül');
      const enabled = interaction.options.getBoolean('aktif');

      const updated = await client.wordle.updateConfig(interaction.guildId, {
        ...(channel ? { channelId: channel.id } : {}),
        ...(hour !== null ? { postHour: hour } : {}),
        ...(reward !== null ? { baseRewardPoints: reward } : {}),
        ...(enabled !== null ? { enabled } : {}),
      });
      await interaction.reply(v2Payload(buildWordleConfigCard(updated), true));
      return;
    }

    const channel = interaction.options.getChannel('kanal');
    const res = await client.wordle.postDailyLobby(client, interaction.guildId, {
      ...(channel ? { forceChannelId: channel.id } : {}),
    });
    await interaction.reply(
      v2Payload(
        buildInfoCard({
          title: res.ok ? '🟩 Wordle Kartı Gönderildi!' : '❌ Gönderilemedi',
          description: res.message,
          color: res.ok ? UI_COLORS.emerald : UI_COLORS.rose,
        }),
        true,
      ),
    );
  },
};

export default wordleAyarCommand;
