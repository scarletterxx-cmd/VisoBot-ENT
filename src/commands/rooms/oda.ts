import {
  ChannelType,
  escapeMarkdown,
  MessageFlags,
  SlashCommandBuilder,
  type Client,
} from 'discord.js';
import type { VisoClient } from '../../client/VisoClient.js';
import { ECONOMY_CONFIG, type RoomDurationDays } from '../../config/economy.js';
import type { PrivateRoom } from '../../services/privateRoomService.js';
import type { SlashCommand } from '../../types/command.js';
import { dispatchAuditLog } from '../../utils/auditLog.js';
import { logger } from '../../utils/logger.js';
import {
  buildRoomControlPanel,
  buildRoomKnockPickerCard,
  buildRoomShopCard,
} from '../../utils/roomUi.js';
import { buildInfoCard, UI_COLORS, v2Payload } from '../../utils/ui.js';

export async function postControlPanelInRoomChannel(
  client: Client,
  room: PrivateRoom,
  ownerAvatarUrl?: string,
): Promise<string | null> {
  try {
    const channel = await client.channels.fetch(room.channelId);
    if (!channel || channel.type !== ChannelType.GuildVoice) return null;

    const panel = buildRoomControlPanel(room, ownerAvatarUrl, {
      memberCount: channel.members.size,
    });
    const sent = await channel.send({
      ...v2Payload(panel),
      allowedMentions: { users: [room.ownerId] },
    });
    return sent.id;
  } catch (err) {
    logger.warn({ err, channelId: room.channelId }, 'Failed to post control panel in voice chat');
    return null;
  }
}

export async function refreshControlPanelMessage(
  client: Client,
  room: PrivateRoom,
  ownerAvatarUrl?: string,
): Promise<void> {
  if (!room.controlMessageId) return;
  try {
    const channel = await client.channels.fetch(room.channelId);
    if (!channel || channel.type !== ChannelType.GuildVoice) return;
    const msg = await channel.messages.fetch(room.controlMessageId).catch(() => null);
    if (!msg) return;

    await msg.edit({
      components: [
        buildRoomControlPanel(room, ownerAvatarUrl, { memberCount: channel.members.size }),
      ],
    });
  } catch (err) {
    logger.debug({ err, channelId: room.channelId }, 'Could not refresh room control message');
  }
}

export const odaCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('oda')
    .setDescription('VisoPuan ile süreli özel ses odası kirala ve yönet')
    .addSubcommand((sub) =>
      sub
        .setName('aç')
        .setDescription('Özel oda mağazasını açar veya seçtiğin süreyle hemen oda kiralar')
        .addIntegerOption((opt) =>
          opt
            .setName('süre')
            .setDescription('Kiralama süresi (boş bırakırsan mağaza açılır)')
            .addChoices(
              { name: '⚡ 1 Gün', value: 1 },
              { name: '🔥 7 Gün', value: 7 },
              { name: '👑 30 Gün', value: 30 },
            )
            .setRequired(false),
        )
        .addStringOption((opt) =>
          opt
            .setName('isim')
            .setDescription('Odanın başlangıç ismi')
            .setMinLength(2)
            .setMaxLength(ECONOMY_CONFIG.privateRooms.maxNameLength)
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('panel')
        .setDescription('Sahibi veya moderatörü olduğun özel odanın kontrol panelini açar'),
    )
    .addSubcommand((sub) =>
      sub
        .setName('uzat')
        .setDescription('Aktif özel odanın süresini VisoPuan ile uzatır')
        .addIntegerOption((opt) =>
          opt
            .setName('süre')
            .setDescription('Eklenecek süre')
            .addChoices(
              { name: '⚡ +1 Gün', value: 1 },
              { name: '🔥 +7 Gün', value: 7 },
              { name: '👑 +30 Gün', value: 30 },
            )
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('kapı-çal')
        .setDescription('Kilitli bir özel locaya katılma isteği (kapı çalma) gönderir')
        .addChannelOption((opt) =>
          opt
            .setName('oda')
            .setDescription('Kapısını çalacağın kilitli ses odası (boş bırakırsan liste açılır)')
            .addChannelTypes(ChannelType.GuildVoice)
            .setRequired(false),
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

    if (sub === 'aç') {
      const duration = interaction.options.getInteger('süre') as RoomDurationDays | null;
      const customName = interaction.options.getString('isim') ?? undefined;

      if (!duration) {
        const [profile, settings] = await Promise.all([
          client.engagement.getProfile(interaction.guildId, interaction.user.id),
          client.engagement.getGuildSettings(interaction.guildId),
        ]);
        const shopCard = buildRoomShopCard({
          userId: interaction.user.id,
          repCount: profile.repCount,
          visoPoints: profile.visoPoints,
          settings,
        });
        await interaction.reply(v2Payload(shopCard, true));
        return;
      }

      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const result = await client.rooms.purchaseAndCreateRoom({
        guild: interaction.guild,
        ownerId: interaction.user.id,
        ownerUsername: interaction.user.username,
        days: duration,
        ...(customName !== undefined ? { customName } : {}),
      });

      if (!result.ok) {
        const errCard = buildInfoCard({
          title: '❌ Oda Açılamadı',
          description: result.message,
          color: UI_COLORS.rose,
        });
        await interaction.editReply(v2Payload(errCard));
        return;
      }

      const avatarUrl = interaction.user.displayAvatarURL();
      const controlMsgId = await postControlPanelInRoomChannel(client, result.room, avatarUrl);
      const finalRoom = controlMsgId
        ? await client.rooms.saveRoom({ ...result.room, controlMessageId: controlMsgId })
        : result.room;

      await interaction.editReply(v2Payload(buildRoomControlPanel(finalRoom, avatarUrl)));
      void dispatchAuditLog(client, interaction.guildId, {
        title: '🎙️ Özel Oda Açıldı',
        description: `<@${interaction.user.id}> üyesi **${duration} günlük** <#${finalRoom.channelId}> (\`${finalRoom.channelName}\`) locasını açtı.`,
        color: UI_COLORS.cyan,
      });
      return;
    }

    if (sub === 'panel') {
      const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
      const room = await client.rooms.findManagedRoom(
        interaction.guildId,
        interaction.user.id,
        member?.voice.channelId,
      );
      if (!room) {
        const card = buildInfoCard({
          title: 'ℹ️ Aktif Odan Yok',
          description:
            'Henüz sahibi veya moderatörü olduğun aktif bir özel oda yok. Açmak için `/oda aç` komutunu kullanabilirsin.',
          color: UI_COLORS.amber,
        });
        await interaction.reply(v2Payload(card, true));
        return;
      }

      const channelExists = await interaction.guild.channels
        .fetch(room.channelId)
        .catch(() => null);
      if (!channelExists) {
        await client.rooms.removeRoomRecord(room.channelId);
        const card = buildInfoCard({
          title: '⚠️ Oda Bulunamadı',
          description: 'Oda kanalı Discord üzerinde bulunamadığı için veritabanı kaydı temizlendi.',
          color: UI_COLORS.rose,
        });
        await interaction.reply(v2Payload(card, true));
        return;
      }

      const owner = await client.users.fetch(room.ownerId).catch(() => null);
      const memberCount =
        channelExists.type === ChannelType.GuildVoice ? channelExists.members.size : undefined;
      await interaction.reply(
        v2Payload(
          buildRoomControlPanel(
            room,
            owner?.displayAvatarURL(),
            memberCount !== undefined ? { memberCount } : undefined,
          ),
          true,
        ),
      );
      return;
    }

    if (sub === 'uzat') {
      const days = interaction.options.getInteger('süre', true) as RoomDurationDays;
      const result = await client.rooms.extendRoom(interaction.guildId, interaction.user.id, days);

      if (!result.ok) {
        const errCard = buildInfoCard({
          title: '❌ Süre Uzatılamadı',
          description: result.message,
          color: UI_COLORS.rose,
        });
        await interaction.reply(v2Payload(errCard, true));
        return;
      }

      const avatarUrl = interaction.user.displayAvatarURL();
      await refreshControlPanelMessage(client, result.room, avatarUrl);
      const roomCh = await interaction.guild.channels
        .fetch(result.room.channelId)
        .catch(() => null);
      const memberCount =
        roomCh && roomCh.type === ChannelType.GuildVoice ? roomCh.members.size : undefined;
      await interaction.reply(
        v2Payload(
          buildRoomControlPanel(
            result.room,
            avatarUrl,
            memberCount !== undefined ? { memberCount } : undefined,
          ),
          true,
        ),
      );
      void dispatchAuditLog(client, interaction.guildId, {
        title: '⏳ Özel Oda Süresi Uzatıldı',
        description: `<@${interaction.user.id}> üyesi <#${result.room.channelId}> locasına **+${days} gün** ekledi.`,
        color: UI_COLORS.emerald,
      });
      return;
    }

    if (sub === 'kapı-çal') {
      const targetChannel = interaction.options.getChannel('oda');
      if (!targetChannel) {
        const allRooms = await client.rooms.getAllRooms();
        const lockedRooms = allRooms.filter(
          (r) => r.guildId === interaction.guildId && r.isLocked && !r.isHidden,
        );
        await interaction.reply(v2Payload(buildRoomKnockPickerCard(lockedRooms), true));
        return;
      }

      const res = await client.rooms.knockRoom({
        guild: interaction.guild,
        channelId: targetChannel.id,
        requesterId: interaction.user.id,
        requesterName: escapeMarkdown(interaction.user.displayName),
      });
      await interaction.reply(
        v2Payload(
          buildInfoCard({
            title: res.ok ? '🚪 Kapı Çalındı!' : '⚠️ İstek Gönderilemedi',
            description: res.message,
            color: res.ok ? UI_COLORS.cyan : UI_COLORS.amber,
          }),
          true,
        ),
      );
    }
  },
};

export default odaCommand;
