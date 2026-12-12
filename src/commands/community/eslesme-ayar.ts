import { ChannelType, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import type { VisoClient } from '../../client/VisoClient.js';
import { ECONOMY_CONFIG } from '../../config/economy.js';
import { GAZETTE_WEEKDAY_LABELS } from '../../services/gazetteService.js';
import type { SlashCommand } from '../../types/command.js';
import { buildBlindBuddyConfigCard } from '../../utils/communitySocialUi.js';
import { buildInfoCard, UI_COLORS, v2Payload } from '../../utils/ui.js';

const WEEKDAY_CHOICES = GAZETTE_WEEKDAY_LABELS.map((label, idx) => ({
  name: label,
  value: idx,
}));

export const eslesmeAyarCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('eslesme-ayar')
    .setDescription('Haftalık Rastgele Eşleşme (Blind Buddy) ayarlarını yönetir')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub.setName('goruntule').setDescription('Mevcut eşleşme ayarlarını gösterir'),
    )
    .addSubcommand((sub) =>
      sub
        .setName('ayarla')
        .setDescription('Eşleşme kanalı, günü, saati ve görev ödülünü ayarlar')
        .addChannelOption((opt) =>
          opt
            .setName('kanal')
            .setDescription('Eşleşme duyurularının atılacağı kanal')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('gun')
            .setDescription('Otomatik eşleştirme günü')
            .addChoices(...WEEKDAY_CHOICES),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('saat')
            .setDescription('Otomatik eşleştirme saati (0-23, TR)')
            .setMinValue(0)
            .setMaxValue(23),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('odul')
            .setDescription(`Görev ödülü (${ECONOMY_CONFIG.currencyName})`)
            .setMinValue(0)
            .setMaxValue(500),
        )
        .addBooleanOption((opt) => opt.setName('aktif').setDescription('Sistem aktif olsun mu?')),
    )
    .addSubcommand((sub) =>
      sub
        .setName('eslestir')
        .setDescription('Bekleme havuzundaki üyeleri hemen şimdi rastgele eşleştirir'),
    )
    .addSubcommand((sub) =>
      sub
        .setName('gonder')
        .setDescription('Ayarlı kanala interaktif Haftalık Eşleşme kartını gönderir')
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
      const config = await client.blindBuddy.getConfig(interaction.guildId);
      await interaction.reply(v2Payload(buildBlindBuddyConfigCard(config), true));
      return;
    }

    if (sub === 'ayarla') {
      const channel = interaction.options.getChannel('kanal');
      const weekday = interaction.options.getInteger('gun');
      const hour = interaction.options.getInteger('saat');
      const reward = interaction.options.getInteger('odul');
      const enabled = interaction.options.getBoolean('aktif');

      const updated = await client.blindBuddy.updateConfig(interaction.guildId, {
        ...(channel ? { channelId: channel.id } : {}),
        ...(weekday !== null ? { pairWeekday: weekday } : {}),
        ...(hour !== null ? { pairHour: hour } : {}),
        ...(reward !== null ? { rewardPoints: reward } : {}),
        ...(enabled !== null ? { enabled } : {}),
      });
      await interaction.reply(v2Payload(buildBlindBuddyConfigCard(updated), true));
      return;
    }

    if (sub === 'eslestir') {
      const res = await client.blindBuddy.runPairing(interaction.guildId);
      if (!res.ok) {
        await interaction.reply(
          v2Payload(
            buildInfoCard({
              title: '⚠️ Eşleştirme Yapılamadı',
              description: res.message,
              color: UI_COLORS.rose,
            }),
            true,
          ),
        );
        return;
      }

      await client.blindBuddy.postBuddyBoard(client, interaction.guildId);
      await interaction.reply(
        v2Payload(
          buildInfoCard({
            title: '🤝 Eşleştirme Tamamlandı!',
            description: `Havuzdaki üyelerden **${res.createdPairs.length}** yeni grup oluşturuldu ve görevleri dağıtıldı!`,
            color: UI_COLORS.emerald,
          }),
          true,
        ),
      );
      return;
    }

    if (sub === 'gonder') {
      const channel = interaction.options.getChannel('kanal');
      const res = await client.blindBuddy.postBuddyBoard(client, interaction.guildId, {
        ...(channel ? { forceChannelId: channel.id } : {}),
      });
      await interaction.reply(
        v2Payload(
          buildInfoCard({
            title: res.ok ? '✅ Kart Gönderildi' : '❌ Gönderilemedi',
            description: res.message,
            color: res.ok ? UI_COLORS.emerald : UI_COLORS.rose,
          }),
          true,
        ),
      );
    }
  },
};

export default eslesmeAyarCommand;
