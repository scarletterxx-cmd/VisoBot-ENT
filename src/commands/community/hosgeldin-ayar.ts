import { ChannelType, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import type { VisoClient } from '../../client/VisoClient.js';
import { ECONOMY_CONFIG } from '../../config/economy.js';
import type { SlashCommand } from '../../types/command.js';
import { buildInfoCard, UI_COLORS, v2Payload } from '../../utils/ui.js';
import { buildBoostCard, buildWelcomeCard, buildWelcomeConfigCard } from '../../utils/welcomeUi.js';

export const hosgeldinAyarCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('hoşgeldin-ayar')
    .setDescription('Hoş Geldin karşılama kartı ve Sunucu Boost ödülü ayarlarını yönetir')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub.setName('görüntüle').setDescription('Mevcut Hoş Geldin & Boost ayarlarını gösterir'),
    )
    .addSubcommand((sub) =>
      sub
        .setName('hoşgeldin')
        .setDescription('Yeni üye karşılama kanalını, mesajını ve otomatik rolünü ayarlar')
        .addBooleanOption((opt) =>
          opt.setName('durum').setDescription('Hoş Geldin sistemi açık/kapalı').setRequired(false),
        )
        .addChannelOption((opt) =>
          opt
            .setName('kanal')
            .setDescription('Hoş Geldin kartının gönderileceği metin kanalı')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
            .setRequired(false),
        )
        .addStringOption((opt) =>
          opt
            .setName('mesaj')
            .setDescription('Özel mesaj şablonu ({user}, {server}, {memberCount} kullanabilirsin)')
            .setMaxLength(400)
            .setRequired(false),
        )
        .addRoleOption((opt) =>
          opt
            .setName('oto_rol')
            .setDescription('Sunucuya yeni katılanlara otomatik verilecek rol')
            .setRequired(false),
        )
        .addBooleanOption((opt) =>
          opt
            .setName('rol_sıfırla')
            .setDescription('Otomatik hoş geldin rolünü kaldır')
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('boost')
        .setDescription(
          'Sunucuya Boost basanlara verilecek VisoPuan ödülünü ve duyuru kanalını ayarlar',
        )
        .addBooleanOption((opt) =>
          opt.setName('durum').setDescription('Boost ödül sistemi açık/kapalı').setRequired(false),
        )
        .addChannelOption((opt) =>
          opt
            .setName('kanal')
            .setDescription('Boost kartının gönderileceği metin kanalı')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
            .setRequired(false),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('ödül')
            .setDescription(
              `Boost basana verilecek ${ECONOMY_CONFIG.currencyName} (varsayılan: 50)`,
            )
            .setMinValue(0)
            .setMaxValue(500)
            .setRequired(false),
        )
        .addStringOption((opt) =>
          opt
            .setName('mesaj')
            .setDescription('Özel boost mesajı ({user}, {server}, {points}, {boostCount})')
            .setMaxLength(400)
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('test')
        .setDescription('Hoş Geldin veya Boost kartını önizleme olarak test eder')
        .addStringOption((opt) =>
          opt
            .setName('tür')
            .setDescription('Test edilecek kart türü')
            .setRequired(true)
            .addChoices(
              { name: '👋 Hoş Geldin Kartı', value: 'hosgeldin' },
              { name: '🚀 Boost Ödülü Kartı', value: 'boost' },
            ),
        ),
    ),
  cooldown: 3,
  async execute(interaction) {
    if (!interaction.inGuild() || !interaction.guildId || !interaction.guild) {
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
      await interaction.reply(v2Payload(buildWelcomeConfigCard(settings), true));
      return;
    }

    if (subcommand === 'hoşgeldin') {
      const enabled = interaction.options.getBoolean('durum');
      const channel = interaction.options.getChannel('kanal');
      const message = interaction.options.getString('mesaj')?.trim();
      const autoRole = interaction.options.getRole('oto_rol');
      const resetRole = interaction.options.getBoolean('rol_sıfırla') ?? false;

      const updated = await client.engagement.updateGuildSettings(interaction.guildId, {
        ...(enabled !== null ? { welcomeEnabled: enabled } : {}),
        ...(channel ? { welcomeChannelId: channel.id } : {}),
        ...(message !== undefined ? { welcomeMessage: message || null } : {}),
        ...(resetRole
          ? { welcomeAutoRoleId: null }
          : autoRole
            ? { welcomeAutoRoleId: autoRole.id }
            : {}),
      });

      await interaction.reply(v2Payload(buildWelcomeConfigCard(updated), true));
      return;
    }

    if (subcommand === 'boost') {
      const enabled = interaction.options.getBoolean('durum');
      const channel = interaction.options.getChannel('kanal');
      const rewardPoints = interaction.options.getInteger('ödül');
      const message = interaction.options.getString('mesaj')?.trim();

      const updated = await client.engagement.updateGuildSettings(interaction.guildId, {
        ...(enabled !== null ? { boostEnabled: enabled } : {}),
        ...(channel ? { boostChannelId: channel.id } : {}),
        ...(rewardPoints !== null ? { boostRewardPoints: rewardPoints } : {}),
        ...(message !== undefined ? { boostMessage: message || null } : {}),
      });

      await interaction.reply(v2Payload(buildWelcomeConfigCard(updated), true));
      return;
    }

    // subcommand === 'test'
    const kind = interaction.options.getString('tür', true);
    const [settings, profile] = await Promise.all([
      client.engagement.getGuildSettings(interaction.guildId),
      client.engagement.getProfile(interaction.guildId, interaction.user.id),
    ]);

    if (kind === 'hosgeldin') {
      const card = buildWelcomeCard({
        userId: interaction.user.id,
        displayName: interaction.user.displayName,
        avatarUrl: interaction.user.displayAvatarURL({ size: 256 }),
        serverName: interaction.guild.name,
        memberCount: interaction.guild.memberCount,
        accountCreatedAtMs: interaction.user.createdTimestamp,
        messageTemplate: settings.welcomeMessage,
        autoRoleId: settings.welcomeAutoRoleId,
        isTest: true,
      });
      await interaction.reply(v2Payload(card, true));
      return;
    }

    const card = buildBoostCard({
      userId: interaction.user.id,
      displayName: interaction.user.displayName,
      avatarUrl: interaction.user.displayAvatarURL({ size: 256 }),
      serverName: interaction.guild.name,
      memberCount: interaction.guild.memberCount,
      boostCount: interaction.guild.premiumSubscriptionCount ?? 1,
      rewardPoints: settings.boostRewardPoints,
      totalVisoPoints: profile.visoPoints + settings.boostRewardPoints,
      messageTemplate: settings.boostMessage,
      isTest: true,
    });
    await interaction.reply(v2Payload(card, true));
  },
};

export default hosgeldinAyarCommand;
