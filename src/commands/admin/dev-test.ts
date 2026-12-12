import { PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import type { VisoClient } from '../../client/VisoClient.js';
import { ECONOMY_CONFIG } from '../../config/economy.js';
import type { SlashCommand } from '../../types/command.js';
import { launchNumberGuessRound } from '../../utils/numberGuessDispatcher.js';
import { buildInfoCard, UI_COLORS, v2Payload } from '../../utils/ui.js';

export const devTestCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('dev-test')
    .setDescription('[GİZLİ] Yönetici test araçları (puan, rep, günlük sıfırlama, oda süresi)')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addSubcommand((sub) =>
      sub
        .setName('puan-ekle')
        .setDescription('Test için kullanıcıya VisoPuan ekler veya çıkarır')
        .addIntegerOption((opt) =>
          opt.setName('miktar').setDescription('Eklenecek/çıkarılacak miktar').setRequired(true),
        )
        .addUserOption((opt) =>
          opt.setName('kullanıcı').setDescription('Hedef üye (varsayılan: sen)').setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('rep-ekle')
        .setDescription('Test için kullanıcıya Rep ekler veya çıkarır')
        .addIntegerOption((opt) =>
          opt.setName('miktar').setDescription('Eklenecek/çıkarılacak Rep').setRequired(true),
        )
        .addUserOption((opt) =>
          opt.setName('kullanıcı').setDescription('Hedef üye (varsayılan: sen)').setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('günlük-sıfırla')
        .setDescription('Test için kullanıcının günlük ödül kilidini açar')
        .addUserOption((opt) =>
          opt.setName('kullanıcı').setDescription('Hedef üye (varsayılan: sen)').setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('oda-süre')
        .setDescription('Test için aktif özel odanın bitiş süresini saniye cinsinden ayarlar')
        .addIntegerOption((opt) =>
          opt
            .setName('saniye')
            .setDescription('Kaç saniye sonra otomatik silinsin? (5-3600)')
            .setMinValue(5)
            .setMaxValue(3600)
            .setRequired(true),
        )
        .addUserOption((opt) =>
          opt.setName('sahip').setDescription('Oda sahibi (varsayılan: sen)').setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('sayı-tahmini')
        .setDescription('Test için bulunduğun veya ayarlı etkinlik kanalında sayı tahmini başlatır')
        .addIntegerOption((opt) =>
          opt
            .setName('süre_saniye')
            .setDescription('Tur süresi (saniye, varsayılan: 120)')
            .setMinValue(15)
            .setMaxValue(600)
            .setRequired(false),
        ),
    ),
  cooldown: 1,
  async execute(interaction) {
    if (
      !interaction.inGuild() ||
      !interaction.guildId ||
      !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)
    ) {
      const card = buildInfoCard({
        title: '🔒 Erişim Engellendi',
        description: 'Bu gizli test komutunu yalnızca sunucu yöneticileri kullanabilir.',
        color: UI_COLORS.rose,
      });
      await interaction.reply(v2Payload(card, true));
      return;
    }

    const client = interaction.client as VisoClient;
    const sub = interaction.options.getSubcommand();

    if (sub === 'puan-ekle') {
      const target = interaction.options.getUser('kullanıcı') ?? interaction.user;
      const amount = interaction.options.getInteger('miktar', true);
      const profile = await client.engagement.adjustTestStats(interaction.guildId, target.id, {
        pointsDelta: amount,
      });

      const card = buildInfoCard({
        title: `🧪 Test: ${ECONOMY_CONFIG.currencyName} Güncellendi`,
        description: [
          `> 👤 **Üye:** <@${target.id}>`,
          `> 💎 **Değişim:** \`${amount >= 0 ? `+${amount}` : amount}\``,
          `> 💰 **Yeni Bakiye:** \`${profile.visoPoints} ${ECONOMY_CONFIG.currencyName}\``,
        ].join('\n'),
        color: UI_COLORS.cyan,
        footer: 'Gizli Test Modu • Sadece sen görüyorsun',
      });
      await interaction.reply(v2Payload(card, true));
      return;
    }

    if (sub === 'rep-ekle') {
      const target = interaction.options.getUser('kullanıcı') ?? interaction.user;
      const amount = interaction.options.getInteger('miktar', true);
      const profile = await client.engagement.adjustTestStats(interaction.guildId, target.id, {
        repDelta: amount,
      });

      const card = buildInfoCard({
        title: '🧪 Test: Rep Güncellendi',
        description: [
          `> 👤 **Üye:** <@${target.id}>`,
          `> ⭐ **Değişim:** \`${amount >= 0 ? `+${amount}` : amount}\``,
          `> 🏆 **Yeni Rep:** \`${profile.repCount}\``,
        ].join('\n'),
        color: UI_COLORS.gold,
        footer: 'Gizli Test Modu • Sadece sen görüyorsun',
      });
      await interaction.reply(v2Payload(card, true));
      return;
    }

    if (sub === 'günlük-sıfırla') {
      const target = interaction.options.getUser('kullanıcı') ?? interaction.user;
      await client.engagement.resetDailyForTest(interaction.guildId, target.id);

      const card = buildInfoCard({
        title: '🧪 Test: Günlük Ödül Sıfırlandı',
        description: `<@${target.id}> artık \`/günlük\` komutunu hemen tekrar test edebilir.`,
        color: UI_COLORS.emerald,
        footer: 'Gizli Test Modu • Sadece sen görüyorsun',
      });
      await interaction.reply(v2Payload(card, true));
      return;
    }

    if (sub === 'oda-süre') {
      const target = interaction.options.getUser('sahip') ?? interaction.user;
      const seconds = interaction.options.getInteger('saniye', true);
      const updated = await client.rooms.setExpiryForTest(
        interaction.guildId,
        target.id,
        seconds * 1000,
      );

      if (!updated) {
        const card = buildInfoCard({
          title: '⚠️ Oda Bulunamadı',
          description: `<@${target.id}> kullanıcısına ait aktif bir özel oda yok.`,
          color: UI_COLORS.amber,
        });
        await interaction.reply(v2Payload(card, true));
        return;
      }

      const unix = Math.floor(updated.expiresAt / 1000);
      const card = buildInfoCard({
        title: '🧪 Test: Oda Bitiş Süresi Güncellendi',
        description: [
          `> 🔊 **Oda:** <#${updated.channelId}>`,
          `> ⏳ **Yeni Bitiş:** <t:${unix}:R> (**${seconds} saniye** sonra otomatik silinecek)`,
        ].join('\n'),
        color: UI_COLORS.purple,
        footer: 'Gizli Test Modu • Sadece sen görüyorsun',
      });
      await interaction.reply(v2Payload(card, true));
      return;
    }

    if (sub === 'sayı-tahmini') {
      const seconds = interaction.options.getInteger('süre_saniye') ?? 120;
      const settings = await client.engagement.getGuildSettings(interaction.guildId);
      const targetChannelId = settings.eventChannelId ?? interaction.channelId;

      const res = await launchNumberGuessRound(client, interaction.guildId, targetChannelId, {
        durationMs: seconds * 1000,
      });

      if (!res.ok) {
        const errCard = buildInfoCard({
          title: '🧪 Test Başlatılamadı',
          description: res.message,
          color: UI_COLORS.rose,
        });
        await interaction.reply(v2Payload(errCard, true));
        return;
      }

      const okCard = buildInfoCard({
        title: '🧪 Test: Sayı Tahmini Başlatıldı',
        description: `<#${res.channelId}> kanalında **${seconds} saniyelik** test turu başladı!`,
        color: UI_COLORS.cyan,
        footer: 'Gizli Test Modu • Sadece sen görüyorsun',
      });
      await interaction.reply(v2Payload(okCard, true));
    }
  },
};

export default devTestCommand;
