import { SlashCommandBuilder } from 'discord.js';
import type { VisoClient } from '../../client/VisoClient.js';
import { ECONOMY_CONFIG, REP_TAGS, type RepTagKey } from '../../config/economy.js';
import type { SlashCommand } from '../../types/command.js';
import { dispatchRepLog } from '../../utils/repLog.js';
import { formatDurationTr } from '../../utils/time.js';
import { buildInfoCard, buildRepCardPayload, UI_COLORS, v2Payload } from '../../utils/ui.js';

export const repCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('rep')
    .setDescription('Bir üyeye itibar (+1 Rep) ve VisoPuan kazandırır')
    .addUserOption((option) =>
      option.setName('kullanıcı').setDescription('Rep verilecek üye').setRequired(true),
    )
    .addStringOption((option) =>
      option
        .setName('kategori')
        .setDescription('Rep rozet kategorisi')
        .setRequired(false)
        .addChoices(
          { name: `${REP_TAGS.yardim.emoji} ${REP_TAGS.yardim.label}`, value: 'yardim' },
          { name: `${REP_TAGS.eglence.emoji} ${REP_TAGS.eglence.label}`, value: 'eglence' },
          { name: `${REP_TAGS.guvenilir.emoji} ${REP_TAGS.guvenilir.label}`, value: 'guvenilir' },
          { name: `${REP_TAGS.aktif.emoji} ${REP_TAGS.aktif.label}`, value: 'aktif' },
        ),
    )
    .addStringOption((option) =>
      option
        .setName('sebep')
        .setDescription('Neden rep veriyorsun?')
        .setMaxLength(ECONOMY_CONFIG.rep.maxReasonLength)
        .setRequired(false),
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

    const target = interaction.options.getUser('kullanıcı', true);
    if (target.bot) {
      const card = buildInfoCard({
        title: '🤖 Geçersiz Hedef',
        description: 'Botlara rep veremezsin.',
        color: UI_COLORS.rose,
      });
      await interaction.reply(v2Payload(card, true));
      return;
    }

    const tag = (interaction.options.getString('kategori') ?? undefined) as RepTagKey | undefined;
    const reason = interaction.options.getString('sebep') ?? undefined;
    const client = interaction.client as VisoClient;

    const result = await client.engagement.giveRep({
      guildId: interaction.guildId,
      fromUserId: interaction.user.id,
      toUserId: target.id,
      ...(reason !== undefined ? { reason } : {}),
      ...(tag !== undefined ? { tag } : {}),
      source: 'command',
    });

    if (!result.ok) {
      if (result.code === 'SELF_REP') {
        const card = buildInfoCard({
          title: '🚫 Kendine Rep Verilemez',
          description: 'Kendi kendine rep veremezsin; başka bir üyeyi takdir et!',
          color: UI_COLORS.rose,
        });
        await interaction.reply(v2Payload(card, true));
        return;
      }

      const remaining = formatDurationTr(result.remainingMs ?? 60_000);
      const description =
        result.code === 'TARGET_COOLDOWN'
          ? `<@${target.id}> kullanıcısına tekrar rep verebilmek için **${remaining}** beklemelisin.`
          : `Tekrar rep verebilmek için **${remaining}** beklemelisin.`;

      const card = buildInfoCard({
        title: '⏳ Rep Bekleme Süresi',
        description,
        color: UI_COLORS.amber,
      });
      await interaction.reply(v2Payload(card, true));
      return;
    }

    await interaction.deferReply();
    void client.weekly.recordRep(interaction.guildId, target.id).catch(() => {});
    void client.gazette
      .recordRep(interaction.guildId, interaction.user.id, target.id)
      .catch(() => {});
    void client.blindBuddy
      .recordPartnerRep(interaction.guildId, interaction.user.id, target.id, client)
      .catch(() => {});

    const [recipientProfile, settings] = await Promise.all([
      client.engagement.getProfile(interaction.guildId, target.id),
      client.engagement.getGuildSettings(interaction.guildId),
    ]);

    const payload = buildRepCardPayload({
      fromUserId: interaction.user.id,
      toUserId: target.id,
      toDisplayName: target.displayName,
      toAvatarUrl: target.displayAvatarURL({ size: 512 }),
      awardedPoints: result.awardedPoints,
      recipientRepCount: result.recipientRepCount,
      recipientVisoPoints: result.recipientVisoPoints,
      reason: result.reason,
      tag: result.tag,
      repCardMessage: recipientProfile.repCardMessage,
      repCardImageUrl: recipientProfile.repCardImageUrl,
      repCardImageData: recipientProfile.repCardImageData,
      repCardColorHex: recipientProfile.repCardColorHex,
      sourceLabel: 'Slash komutu (/rep) • Kendi kartını /rep-kart ile özelleştirebilirsin',
      includeProfileButton: true,
    });

    await interaction.editReply(payload);

    await dispatchRepLog({
      client,
      logChannelId: settings.repLogChannelId,
      fromUser: interaction.user,
      toUser: target,
      awardedPoints: result.awardedPoints,
      recipientRepCount: result.recipientRepCount,
      recipientVisoPoints: result.recipientVisoPoints,
      reason: result.reason,
      tag: result.tag,
      repCardMessage: recipientProfile.repCardMessage,
      repCardImageUrl: recipientProfile.repCardImageUrl,
      repCardImageData: recipientProfile.repCardImageData,
      repCardColorHex: recipientProfile.repCardColorHex,
      sourceChannelId: interaction.channelId,
      sourceLabel: 'Kaynak: /rep komutu',
    });
  },
};

export default repCommand;
