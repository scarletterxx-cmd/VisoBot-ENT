import { ChannelType, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import type { VisoClient } from '../../client/VisoClient.js';
import { ECONOMY_CONFIG } from '../../config/economy.js';
import type { SlashCommand } from '../../types/command.js';
import { buildEventConfigCard } from '../../utils/eventUi.js';
import { rescheduleGuildNumberGuess } from '../../utils/numberGuessDispatcher.js';
import { buildInfoCard, UI_COLORS, v2Payload } from '../../utils/ui.js';

export const etkinlikAyarCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('etkinlik-ayar')
    .setDescription('Etkinlik sohbet kanalını ve otomatik Sayı Tahmini ayarlarını yönetir')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub.setName('görüntüle').setDescription('Mevcut etkinlik sohbeti ayarlarını gösterir'),
    )
    .addSubcommand((sub) =>
      sub
        .setName('kanal')
        .setDescription('Etkinliklerin yapılacağı sohbet kanalını ve etiket rolünü ayarlar')
        .addChannelOption((opt) =>
          opt
            .setName('kanal')
            .setDescription('Etkinlik sohbet kanalı')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
            .setRequired(true),
        )
        .addRoleOption((opt) =>
          opt
            .setName('rol')
            .setDescription('Etkinlik başlarken etiketlenecek rol (opsiyonel)')
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('sayı-tahmini')
        .setDescription('Otomatik Sayı Tahmini etkinliği ayarlarını özelleştirir')
        .addBooleanOption((opt) =>
          opt.setName('durum').setDescription('Otomatik turlar açık/kapalı').setRequired(false),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('min')
            .setDescription('Minimum sayı (varsayılan: 1)')
            .setMinValue(0)
            .setMaxValue(10000)
            .setRequired(false),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('max')
            .setDescription('Maksimum sayı (varsayılan: 100)')
            .setMinValue(2)
            .setMaxValue(100000)
            .setRequired(false),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('ödül')
            .setDescription(`Kazanan üyenin alacağı ${ECONOMY_CONFIG.currencyName}`)
            .setMinValue(1)
            .setMaxValue(500)
            .setRequired(false),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('aralık_dakika')
            .setDescription('Otomatik turlar arası bekleme (dakika, 5-1440)')
            .setMinValue(5)
            .setMaxValue(1440)
            .setRequired(false),
        )
        .addRoleOption((opt) =>
          opt
            .setName('rol')
            .setDescription('Etkinlik başlarken etiketlenecek rol')
            .setRequired(false),
        )
        .addBooleanOption((opt) =>
          opt
            .setName('rol_sıfırla')
            .setDescription('Etkinlik rol etiketini kaldır')
            .setRequired(false),
        )
        .addStringOption((opt) =>
          opt
            .setName('mod')
            .setDescription('Otomatik turlarda hangi etkinlikler açılsın?')
            .setRequired(false)
            .addChoices(
              { name: '🎲 Karışık (Sayı, Kelime, Matematik, Bilgi)', value: 'all' },
              { name: '🎯 Yalnızca Sayı Tahmini', value: 'guess_only' },
            ),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('koruma')
        .setDescription('Sessiz saatler (00:00–08:00) ve ölü kanal korumasını ayarlar')
        .addBooleanOption((opt) =>
          opt
            .setName('sessiz_saatler')
            .setDescription('Gece sessiz saatlerde otomatik etkinlik dursun mu?')
            .setRequired(false),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('baslangic_saat')
            .setDescription('Sessiz saat başlangıcı (0-23 TR, varsayılan: 0)')
            .setMinValue(0)
            .setMaxValue(23)
            .setRequired(false),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('bitis_saat')
            .setDescription('Sessiz saat bitişi (0-23 TR, varsayılan: 8)')
            .setMinValue(0)
            .setMaxValue(23)
            .setRequired(false),
        )
        .addBooleanOption((opt) =>
          opt
            .setName('aktiflik_sarti')
            .setDescription('Son mesaj botsa yeni otomatik etkinlik atlanılsın mı?')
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
    const sub = interaction.options.getSubcommand();

    if (sub === 'görüntüle') {
      const settings = await client.engagement.getGuildSettings(interaction.guildId);
      await interaction.reply(v2Payload(buildEventConfigCard(settings), true));
      return;
    }

    if (sub === 'kanal') {
      const channel = interaction.options.getChannel('kanal', true);
      const role = interaction.options.getRole('rol');
      const updated = await client.engagement.updateGuildSettings(interaction.guildId, {
        eventChannelId: channel.id,
        ...(role ? { eventRoleId: role.id } : {}),
      });
      await rescheduleGuildNumberGuess(client, interaction.guildId);
      await interaction.reply(v2Payload(buildEventConfigCard(updated), true));
      return;
    }

    if (sub === 'sayı-tahmini') {
      const current = await client.engagement.getGuildSettings(interaction.guildId);
      const enabled = interaction.options.getBoolean('durum');
      const min = interaction.options.getInteger('min');
      const max = interaction.options.getInteger('max');
      const reward = interaction.options.getInteger('ödül');
      const intervalMin = interaction.options.getInteger('aralık_dakika');
      const role = interaction.options.getRole('rol');
      const resetRole = interaction.options.getBoolean('rol_sıfırla') ?? false;
      const mode = interaction.options.getString('mod') as 'all' | 'guess_only' | null;

      const nextMin = min ?? current.guessMin;
      const nextMax = max ?? current.guessMax;
      if (nextMin >= nextMax) {
        const errCard = buildInfoCard({
          title: '⚠️ Geçersiz Aralık',
          description: `Minimum sayı (\`${nextMin}\`), maksimum sayıdan (\`${nextMax}\`) küçük olmalıdır.`,
          color: UI_COLORS.rose,
        });
        await interaction.reply(v2Payload(errCard, true));
        return;
      }

      const updated = await client.engagement.updateGuildSettings(interaction.guildId, {
        ...(enabled !== null ? { guessEnabled: enabled } : {}),
        ...(mode !== null ? { autoEventMode: mode } : {}),
        guessMin: nextMin,
        guessMax: nextMax,
        ...(reward !== null ? { guessRewardPoints: reward } : {}),
        ...(intervalMin !== null ? { guessIntervalMs: intervalMin * 60_000 } : {}),
        ...(resetRole ? { eventRoleId: null } : role ? { eventRoleId: role.id } : {}),
      });
      await rescheduleGuildNumberGuess(client, interaction.guildId);
      await interaction.reply(v2Payload(buildEventConfigCard(updated), true));
      return;
    }

    if (sub === 'koruma') {
      const quietEnabled = interaction.options.getBoolean('sessiz_saatler');
      const startHour = interaction.options.getInteger('baslangic_saat');
      const endHour = interaction.options.getInteger('bitis_saat');
      const requireActivity = interaction.options.getBoolean('aktiflik_sarti');

      const updated = await client.engagement.updateGuildSettings(interaction.guildId, {
        ...(quietEnabled !== null ? { eventQuietHoursEnabled: quietEnabled } : {}),
        ...(startHour !== null ? { eventQuietStartHour: startHour } : {}),
        ...(endHour !== null ? { eventQuietEndHour: endHour } : {}),
        ...(requireActivity !== null ? { eventRequireActivity: requireActivity } : {}),
      });
      await rescheduleGuildNumberGuess(client, interaction.guildId);
      await interaction.reply(v2Payload(buildEventConfigCard(updated), true));
    }
  },
};

export default etkinlikAyarCommand;
