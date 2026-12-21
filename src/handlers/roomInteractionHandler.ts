import {
  ActionRowBuilder,
  ChannelType,
  escapeMarkdown,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type Guild,
  type ModalSubmitInteraction,
  type StringSelectMenuInteraction,
  type UserSelectMenuInteraction,
} from 'discord.js';
import type { VisoClient } from '../client/VisoClient.js';
import {
  postControlPanelInRoomChannel,
  refreshControlPanelMessage,
} from '../commands/rooms/oda.js';
import { ECONOMY_CONFIG, type RoomDurationDays } from '../config/economy.js';
import {
  canManageRoom,
  isRoomModerator,
  isRoomOwner,
  type PrivateRoom,
  type RoomActionResult,
} from '../services/privateRoomService.js';
import { dispatchAuditLog } from '../utils/auditLog.js';
import { renderUserProfileCard } from '../utils/profileBuilder.js';
import {
  buildRoomBanPickerCard,
  buildRoomControlPanel,
  buildRoomDeleteConfirmCard,
  buildRoomExtendCard,
  buildRoomKickPickerCard,
  buildRoomKnockPickerCard,
  buildRoomMemberListCard,
  buildRoomModeratorPickerCard,
  buildRoomShopCard,
  buildRoomUserSelectCard,
  type RoomMemberListItem,
} from '../utils/roomUi.js';
import { buildInfoCard, UI_COLORS, v2Payload } from '../utils/ui.js';

async function replyRoomError(
  interaction:
    | ButtonInteraction
    | UserSelectMenuInteraction
    | StringSelectMenuInteraction
    | ModalSubmitInteraction,
  message: string,
): Promise<void> {
  const card = buildInfoCard({
    title: '⚠️ İşlem Yapılamadı',
    description: message,
    color: UI_COLORS.rose,
  });

  if (interaction.deferred || interaction.replied) {
    await interaction.followUp(v2Payload(card, true));
  } else {
    await interaction.reply(v2Payload(card, true));
  }
}

const OWNER_ONLY_BUTTON_ACTIONS = new Set([
  'modmenu',
  'transfer',
  'delete_ask',
  'delete_confirm',
  'extend_menu',
  'extend_buy',
  'save_preset',
  'apply_preset',
]);
const OWNER_ONLY_SELECT_ACTIONS = new Set(['mod_add', 'mod_remove', 'transfer']);

async function fetchRoomMemberCount(
  guild: Guild | null,
  channelId: string,
): Promise<number | undefined> {
  if (!guild) return undefined;
  const ch = await guild.channels.fetch(channelId).catch(() => null);
  return ch && ch.type === ChannelType.GuildVoice ? ch.members.size : undefined;
}

async function resolveRoomMemberListItems(
  client: VisoClient,
  guild: Guild,
  room: PrivateRoom,
): Promise<RoomMemberListItem[]> {
  const ch = await guild.channels.fetch(room.channelId).catch(() => null);
  const inVoiceIds =
    ch && ch.type === ChannelType.GuildVoice ? new Set(ch.members.keys()) : new Set<string>();

  return Promise.all(
    room.allowedUserIds.map(async (uid) => {
      const cachedMember = guild.members.cache.get(uid);
      if (cachedMember) {
        return {
          id: uid,
          label: escapeMarkdown(cachedMember.displayName),
          inVoice: inVoiceIds.has(uid),
        };
      }
      const user = await client.users.fetch(uid).catch(() => null);
      return {
        id: uid,
        label: user ? escapeMarkdown(user.displayName || user.username) : `Üye (${uid.slice(-4)})`,
        inVoice: inVoiceIds.has(uid),
      };
    }),
  );
}

async function ensureRoomAccessForInteraction(
  interaction: ButtonInteraction | UserSelectMenuInteraction | StringSelectMenuInteraction,
  channelId: string,
  requiredAccess: 'owner' | 'manager',
): Promise<PrivateRoom | null> {
  if (!interaction.guildId) return null;
  const client = interaction.client as VisoClient;
  const room = await client.rooms.getRoomByChannel(channelId);

  if (!room || room.guildId !== interaction.guildId) {
    await replyRoomError(interaction, 'Bu özel oda artık mevcut değil veya süresi dolmuş.');
    return null;
  }

  if (requiredAccess === 'owner' && !isRoomOwner(room, interaction.user.id)) {
    await replyRoomError(
      interaction,
      `Bu işlemi yalnızca oda sahibi (<@${room.ownerId}>) yapabilir.`,
    );
    return null;
  }

  if (requiredAccess === 'manager' && !canManageRoom(room, interaction.user.id)) {
    await replyRoomError(
      interaction,
      `Bu kontrol panelini yalnızca oda sahibi (<@${room.ownerId}>) veya oda moderatörleri kullanabilir.`,
    );
    return null;
  }

  return room;
}

async function syncPanelsAfterMutation(
  interaction:
    | ButtonInteraction
    | ModalSubmitInteraction
    | UserSelectMenuInteraction
    | StringSelectMenuInteraction,
  result: RoomActionResult,
  successText: string,
  options?: { updateMessageInPlace?: boolean },
): Promise<void> {
  if (!result.ok) {
    await replyRoomError(interaction, result.message);
    return;
  }

  const client = interaction.client as VisoClient;
  const [owner, memberCount] = await Promise.all([
    client.users.fetch(result.room.ownerId).catch(() => null),
    fetchRoomMemberCount(interaction.guild, result.room.channelId),
  ]);
  const avatarUrl = owner?.displayAvatarURL();

  if (options?.updateMessageInPlace && !interaction.isModalSubmit() && interaction.message) {
    await interaction.update({
      components: [
        buildRoomControlPanel(
          result.room,
          avatarUrl,
          memberCount !== undefined ? { memberCount } : undefined,
        ),
      ],
    });
    if (result.room.controlMessageId && result.room.controlMessageId !== interaction.message.id) {
      await refreshControlPanelMessage(client, result.room, avatarUrl);
    }
    return;
  }

  await refreshControlPanelMessage(client, result.room, avatarUrl);

  const card = buildInfoCard({
    title: '✅ Oda Güncellendi',
    description: successText,
    color: UI_COLORS.emerald,
  });

  if (interaction.isModalSubmit()) {
    await interaction.reply(v2Payload(card, true));
  } else {
    await interaction.update({ components: [card] });
  }
}

export async function handleRoomButton(interaction: ButtonInteraction): Promise<boolean> {
  const parts = interaction.customId.split(':');
  const namespace = parts[0];
  const action = parts[1];
  const channelId = action === 'extend_buy' ? parts[3] : parts[2];
  if (namespace !== 'oda' && namespace !== 'oda-buy' && namespace !== 'oda-info') return false;

  if (!interaction.inGuild() || !interaction.guild || !interaction.guildId) return true;
  const client = interaction.client as VisoClient;

  if (namespace === 'oda-info') {
    if (action === 'shop') {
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
      return true;
    }

    if (action === 'panel') {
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
            'Henüz sahibi veya moderatörü olduğun aktif bir özel oda yok. Açmak için **Özel Oda Mağazası** butonuna tıklayabilir veya `/oda aç` kullanabilirsin.',
          color: UI_COLORS.amber,
        });
        await interaction.reply(v2Payload(card, true));
        return true;
      }

      const exists = await interaction.guild.channels.fetch(room.channelId).catch(() => null);
      if (!exists) {
        await client.rooms.removeRoomRecord(room.channelId);
        await replyRoomError(
          interaction,
          'Oda kanalı Discord üzerinde bulunamadığı için veritabanı kaydı temizlendi.',
        );
        return true;
      }

      const owner = await client.users.fetch(room.ownerId).catch(() => null);
      const memberCount = exists.type === ChannelType.GuildVoice ? exists.members.size : undefined;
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
      return true;
    }

    if (action === 'profile') {
      const card = await renderUserProfileCard({
        client,
        guild: interaction.guild,
        guildId: interaction.guildId,
        targetUser: interaction.user,
        viewerUserId: interaction.user.id,
        activeTab: 'reps',
      });
      await interaction.reply(v2Payload(card, true));
      return true;
    }

    if (action === 'knock') {
      const allRooms = await client.rooms.getAllRooms();
      const lockedRooms = allRooms.filter(
        (r) => r.guildId === interaction.guildId && r.isLocked && !r.isHidden,
      );
      await interaction.reply(v2Payload(buildRoomKnockPickerCard(lockedRooms), true));
      return true;
    }

    return true;
  }

  if (namespace === 'oda-buy') {
    const days = Number(action) as RoomDurationDays;
    if (days !== 1 && days !== 7 && days !== 30) return true;

    await interaction.deferUpdate();
    const result = await client.rooms.purchaseAndCreateRoom({
      guild: interaction.guild,
      ownerId: interaction.user.id,
      ownerUsername: interaction.user.username,
      days,
    });

    if (!result.ok) {
      await interaction.editReply({
        components: [
          buildInfoCard({
            title: '❌ Oda Açılamadı',
            description: result.message,
            color: UI_COLORS.rose,
          }),
        ],
      });
      return true;
    }

    const avatarUrl = interaction.user.displayAvatarURL();
    const controlMsgId = await postControlPanelInRoomChannel(client, result.room, avatarUrl);
    const finalRoom = controlMsgId
      ? await client.rooms.saveRoom({ ...result.room, controlMessageId: controlMsgId })
      : result.room;

    await interaction.editReply({
      components: [buildRoomControlPanel(finalRoom, avatarUrl)],
    });
    void dispatchAuditLog(client, interaction.guildId, {
      title: '🎙️ Özel Oda Açıldı',
      description: `<@${interaction.user.id}> üyesi **${days} günlük** <#${finalRoom.channelId}> (\`${finalRoom.channelName}\`) locasını açtı.`,
      color: UI_COLORS.cyan,
    });
    return true;
  }

  if (!channelId || !action) return true;
  const requiredAccess = OWNER_ONLY_BUTTON_ACTIONS.has(action) ? 'owner' : 'manager';
  const room = await ensureRoomAccessForInteraction(interaction, channelId, requiredAccess);
  if (!room) return true;

  if (action === 'rename') {
    const modal = new ModalBuilder()
      .setCustomId(`oda-modal:rename:${room.channelId}`)
      .setTitle('Oda İsmini Değiştir')
      .addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder()
            .setCustomId('name')
            .setLabel('Yeni Oda İsmi')
            .setStyle(TextInputStyle.Short)
            .setMinLength(2)
            .setMaxLength(ECONOMY_CONFIG.privateRooms.maxNameLength)
            .setValue(room.channelName)
            .setRequired(true),
        ),
      );
    await interaction.showModal(modal);
    return true;
  }

  if (action === 'limit') {
    const modal = new ModalBuilder()
      .setCustomId(`oda-modal:limit:${room.channelId}`)
      .setTitle('Kullanıcı Limitini Ayarla')
      .addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder()
            .setCustomId('limit')
            .setLabel('Limit (0 = Limitsiz, 1-99 arası sayı)')
            .setStyle(TextInputStyle.Short)
            .setMinLength(1)
            .setMaxLength(2)
            .setValue(String(room.userLimit))
            .setPlaceholder('0')
            .setRequired(true),
        ),
      );
    await interaction.showModal(modal);
    return true;
  }

  if (action === 'lock') {
    const res = await client.rooms.toggleLock(
      interaction.guild,
      room.channelId,
      interaction.user.id,
    );
    await syncPanelsAfterMutation(interaction, res, 'Kilit durumu güncellendi.', {
      updateMessageInPlace: true,
    });
    return true;
  }

  if (action === 'hide') {
    const res = await client.rooms.toggleHidden(
      interaction.guild,
      room.channelId,
      interaction.user.id,
    );
    await syncPanelsAfterMutation(interaction, res, 'Görünürlük durumu güncellendi.', {
      updateMessageInPlace: true,
    });
    return true;
  }

  if (action === 'memberlist') {
    const rawPage = Number(parts[3] ?? 0);
    const page = Number.isInteger(rawPage) && rawPage >= 0 ? rawPage : 0;
    const mode = parts[4] ?? 'open';
    const items = await resolveRoomMemberListItems(client, interaction.guild, room);
    const card = buildRoomMemberListCard({ room, items, page });
    if (mode === 'open') {
      await interaction.reply(v2Payload(card, true));
    } else {
      await interaction.update({ components: [card] });
    }
    return true;
  }

  if (action === 'allow') {
    const card = buildRoomUserSelectCard({
      title: '➕ Odaya Kullanıcı Ekle',
      description: 'Odaya katılma ve görme izni vermek istediğin üyeyi seç.',
      customId: `oda-select:allow:${room.channelId}`,
      placeholder: 'İzin verilecek kullanıcıyı seç',
      color: UI_COLORS.emerald,
    });
    await interaction.reply(v2Payload(card, true));
    return true;
  }

  if (action === 'kick') {
    const channel = await interaction.guild.channels.fetch(room.channelId).catch(() => null);
    const actorIsOwner = isRoomOwner(room, interaction.user.id);
    const inRoomMembers =
      channel && channel.type === ChannelType.GuildVoice
        ? [...channel.members.values()]
            .filter((m) => {
              if (m.user.bot || m.id === room.ownerId || m.id === interaction.user.id) return false;
              if (!actorIsOwner && isRoomModerator(room, m.id)) return false;
              return true;
            })
            .map((m) => ({ id: m.id, label: m.displayName }))
        : [];
    await interaction.reply(v2Payload(buildRoomKickPickerCard(room, inRoomMembers), true));
    return true;
  }

  if (action === 'banmenu') {
    const bannedLabels = await Promise.all(
      room.bannedUserIds.map(async (uid) => {
        const user = await client.users.fetch(uid).catch(() => null);
        return { id: uid, label: user ? user.username : `Üye (${uid})` };
      }),
    );
    await interaction.reply(v2Payload(buildRoomBanPickerCard(room, bannedLabels), true));
    return true;
  }

  if (action === 'modmenu') {
    const modLabels = await Promise.all(
      room.moderatorUserIds.map(async (uid) => {
        const user = await client.users.fetch(uid).catch(() => null);
        return { id: uid, label: user ? user.username : `Üye (${uid})` };
      }),
    );
    await interaction.reply(v2Payload(buildRoomModeratorPickerCard(room, modLabels), true));
    return true;
  }

  if (action === 'transfer') {
    const card = buildRoomUserSelectCard({
      title: '👑 Oda Sahipliğini Devret',
      description: 'Odanın yeni sahibi olacak üyeyi seç. Bu işlem geri alınamaz.',
      customId: `oda-select:transfer:${room.channelId}`,
      placeholder: 'Yeni oda sahibini seç',
      color: UI_COLORS.gold,
    });
    await interaction.reply(v2Payload(card, true));
    return true;
  }

  if (action === 'refresh') {
    const [owner, memberCount] = await Promise.all([
      client.users.fetch(room.ownerId).catch(() => null),
      fetchRoomMemberCount(interaction.guild, room.channelId),
    ]);
    const avatarUrl = owner?.displayAvatarURL();
    await interaction.update({
      components: [
        buildRoomControlPanel(
          room,
          avatarUrl,
          memberCount !== undefined ? { memberCount } : undefined,
        ),
      ],
    });
    if (room.controlMessageId && room.controlMessageId !== interaction.message.id) {
      await refreshControlPanelMessage(client, room, avatarUrl);
    }
    return true;
  }

  if (action === 'save_preset') {
    const preset = await client.rooms.saveRoomPreset(
      interaction.guildId,
      interaction.user.id,
      room,
    );
    await interaction.reply(
      v2Payload(
        buildInfoCard({
          title: '💾 Loca Şablonu Kaydedildi!',
          description: [
            'Mevcut oda ayarların şablon olarak kaydedildi — ileride yeni bir loca açtığında **♻️ Şablon Yükle** ile tek tıkla geri yükleyebilirsin:',
            `> 🏷️ **İsim:** \`${preset.channelName}\``,
            `> 👥 **Limit:** \`${preset.userLimit === 0 ? 'Limitsiz' : `${preset.userLimit} kişi`}\``,
            `> 🛡️ **Moderatör Sayısı:** \`${preset.moderatorUserIds.length}\``,
          ].join('\n'),
          color: UI_COLORS.emerald,
        }),
        true,
      ),
    );
    return true;
  }

  if (action === 'apply_preset') {
    const res = await client.rooms.applyRoomPreset(
      interaction.guild,
      room.channelId,
      interaction.user.id,
    );
    await syncPanelsAfterMutation(
      interaction,
      res,
      res.ok
        ? `♻️ Kayıtlı loca şablonun yüklendi (**${res.room.channelName}**, limit: \`${res.room.userLimit === 0 ? 'Limitsiz' : res.room.userLimit}\`, \`${res.room.moderatorUserIds.length}\` moderatör)!`
        : '',
      { updateMessageInPlace: true },
    );
    return true;
  }

  if (action === 'knock_accept') {
    const requesterId = parts[3];
    if (!requesterId) return true;
    const res = await client.rooms.allowUser(
      interaction.guild,
      room.channelId,
      interaction.user.id,
      requesterId,
    );
    if (!res.ok) {
      await replyRoomError(interaction, res.message);
      return true;
    }

    const owner = await client.users.fetch(res.room.ownerId).catch(() => null);
    await refreshControlPanelMessage(client, res.room, owner?.displayAvatarURL());
    await interaction.update({
      components: [
        buildInfoCard({
          title: '✅ Kapı Açıldı!',
          description: `<@${interaction.user.id}> isteği onayladı — <@${requesterId}> artık <#${room.channelId}> odasına katılabilir.`,
          color: UI_COLORS.emerald,
        }),
      ],
    });

    const requesterUser = await client.users.fetch(requesterId).catch(() => null);
    if (requesterUser) {
      await requesterUser
        .send(
          v2Payload(
            buildInfoCard({
              title: '🚪 Kapın Açıldı!',
              description: `**${interaction.guild.name}** sunucusundaki <#${room.channelId}> (\`${room.channelName}\`) locasına katılma isteğin kabul edildi! Artık odaya girebilirsin.`,
              color: UI_COLORS.emerald,
            }),
          ),
        )
        .catch(() => {});
    }
    return true;
  }

  if (action === 'knock_reject') {
    const requesterId = parts[3];
    if (!requesterId) return true;
    await interaction.update({
      components: [
        buildInfoCard({
          title: '❌ İstek Reddedildi',
          description: `<@${requesterId}> kullanıcısının katılma isteği <@${interaction.user.id}> tarafından reddedildi.`,
          color: UI_COLORS.rose,
        }),
      ],
    });
    return true;
  }

  if (action === 'extend_menu') {
    const [profile, settings] = await Promise.all([
      client.engagement.getProfile(interaction.guildId, interaction.user.id),
      client.engagement.getGuildSettings(interaction.guildId),
    ]);
    await interaction.reply(
      v2Payload(buildRoomExtendCard({ room, visoPoints: profile.visoPoints, settings }), true),
    );
    return true;
  }

  if (action === 'extend_buy') {
    const days = Number(parts[2]) as RoomDurationDays;
    if (days !== 1 && days !== 7 && days !== 30) return true;

    const res = await client.rooms.extendRoom(interaction.guildId, interaction.user.id, days);
    if (!res.ok) {
      await replyRoomError(interaction, res.message);
      return true;
    }

    const [profile, owner] = await Promise.all([
      client.engagement.getProfile(interaction.guildId, interaction.user.id),
      client.users.fetch(res.room.ownerId).catch(() => null),
    ]);
    await refreshControlPanelMessage(client, res.room, owner?.displayAvatarURL());
    const expiresUnix = Math.floor(res.room.expiresAt / 1000);
    await interaction.update({
      components: [
        buildInfoCard({
          title: '⏳ Oda Süresi Uzatıldı!',
          description: [
            `<#${res.room.channelId}> odasına **+${days} gün** eklendi!`,
            `> ⏳ **Yeni Bitiş:** <t:${expiresUnix}:R> (<t:${expiresUnix}:f>)`,
            `> 💎 **Kalan Bakiye:** \`${profile.visoPoints} ${ECONOMY_CONFIG.currencyName}\``,
          ].join('\n'),
          color: UI_COLORS.emerald,
        }),
      ],
    });
    void dispatchAuditLog(client, interaction.guildId, {
      title: '⏳ Özel Oda Süresi Uzatıldı',
      description: `<@${interaction.user.id}> üyesi <#${res.room.channelId}> locasına **+${days} gün** ekledi.`,
      color: UI_COLORS.emerald,
    });
    return true;
  }

  if (action === 'delete_ask') {
    await interaction.reply(v2Payload(buildRoomDeleteConfirmCard(room), true));
    return true;
  }

  if (action === 'delete_confirm') {
    const res = await client.rooms.deleteRoom(
      interaction.guild,
      room.channelId,
      interaction.user.id,
    );
    if (!res.ok) {
      await replyRoomError(interaction, res.message);
      return true;
    }

    await interaction.update({
      components: [
        buildInfoCard({
          title: '🗑️ Özel Oda Silindi',
          description: `\`${res.room.channelName}\` kanalı ve veritabanı kaydı başarıyla silindi.`,
          color: UI_COLORS.emerald,
        }),
      ],
    });
    void dispatchAuditLog(client, interaction.guildId, {
      title: '🗑️ Özel Oda Silindi',
      description: `<@${interaction.user.id}> kendi \`${res.room.channelName}\` locasını sildi.`,
      color: UI_COLORS.amber,
    });
    return true;
  }

  return true;
}

export async function handleRoomSelectMenu(
  interaction: UserSelectMenuInteraction | StringSelectMenuInteraction,
): Promise<boolean> {
  if (interaction.customId === 'oda-knock:select') {
    if (!interaction.inGuild() || !interaction.guild) return true;
    const selectedChannelId = interaction.values[0];
    if (!selectedChannelId) return true;
    const client = interaction.client as VisoClient;
    const res = await client.rooms.knockRoom({
      guild: interaction.guild,
      channelId: selectedChannelId,
      requesterId: interaction.user.id,
      requesterName: escapeMarkdown(interaction.user.displayName),
    });
    await interaction.update({
      components: [
        buildInfoCard({
          title: res.ok ? '🚪 Kapı Çalındı!' : '⚠️ İstek Gönderilemedi',
          description: res.message,
          color: res.ok ? UI_COLORS.cyan : UI_COLORS.amber,
        }),
      ],
    });
    return true;
  }

  const [namespace, action, channelId, extraArg] = interaction.customId.split(':');
  if (namespace !== 'oda-select') return false;

  if (!interaction.inGuild() || !interaction.guild || !channelId || !action) return true;
  const requiredAccess = OWNER_ONLY_SELECT_ACTIONS.has(action) ? 'owner' : 'manager';
  const room = await ensureRoomAccessForInteraction(interaction, channelId, requiredAccess);
  if (!room) return true;

  const client = interaction.client as VisoClient;

  if (action === 'list_add') {
    const rawPage = Number(extraArg ?? 0);
    const page = Number.isInteger(rawPage) && rawPage >= 0 ? rawPage : 0;
    const res = await client.rooms.allowUsers(
      interaction.guild,
      room.channelId,
      interaction.user.id,
      interaction.values,
    );
    if (!res.ok) {
      await replyRoomError(interaction, res.message);
      return true;
    }

    const noticeParts: string[] = [];
    if (res.addedIds.length > 0) {
      noticeParts.push(`✅ **${res.addedIds.length} üye** listeye eklendi.`);
    }
    if (res.alreadyAllowedIds.length > 0) {
      noticeParts.push(`ℹ️ ${res.alreadyAllowedIds.length} üye zaten listedeydi.`);
    }
    if (res.skippedIds.length > 0) {
      noticeParts.push(`⚠️ ${res.skippedIds.length} üye (sahip/moderatör) atlandı.`);
    }

    const [items, owner] = await Promise.all([
      resolveRoomMemberListItems(client, interaction.guild, res.room),
      client.users.fetch(res.room.ownerId).catch(() => null),
    ]);
    await refreshControlPanelMessage(client, res.room, owner?.displayAvatarURL());
    await interaction.update({
      components: [
        buildRoomMemberListCard({
          room: res.room,
          items,
          page,
          ...(noticeParts.length > 0 ? { notice: noticeParts.join('  •  ') } : {}),
        }),
      ],
    });
    return true;
  }

  if (action === 'list_remove') {
    const rawPage = Number(extraArg ?? 0);
    const page = Number.isInteger(rawPage) && rawPage >= 0 ? rawPage : 0;
    const res = await client.rooms.removeAllowedUsers(
      interaction.guild,
      room.channelId,
      interaction.user.id,
      interaction.values,
    );
    if (!res.ok) {
      await replyRoomError(interaction, res.message);
      return true;
    }

    const notice =
      res.removedIds.length > 0
        ? `🗑️ **${res.removedIds.length} üye** listeden silindi${res.disconnectedIds.length > 0 ? ` (${res.disconnectedIds.length} kişi odadan çıkarıldı)` : ''}.`
        : 'ℹ️ Seçilen üyeler listeden silinemedi veya zaten listede değildi.';

    const [items, owner] = await Promise.all([
      resolveRoomMemberListItems(client, interaction.guild, res.room),
      client.users.fetch(res.room.ownerId).catch(() => null),
    ]);
    await refreshControlPanelMessage(client, res.room, owner?.displayAvatarURL());
    await interaction.update({
      components: [
        buildRoomMemberListCard({
          room: res.room,
          items,
          page,
          notice,
        }),
      ],
    });
    return true;
  }

  const targetUserId = interaction.values[0];
  if (!targetUserId) return true;

  if (action === 'allow') {
    const res = await client.rooms.allowUser(
      interaction.guild,
      room.channelId,
      interaction.user.id,
      targetUserId,
    );
    await syncPanelsAfterMutation(
      interaction,
      res,
      `<@${targetUserId}> kullanıcısına odaya katılma izni verildi.`,
    );
    return true;
  }

  if (action === 'kick' || action === 'kick_live') {
    const res = await client.rooms.kickUser(
      interaction.guild,
      room.channelId,
      interaction.user.id,
      targetUserId,
    );
    await syncPanelsAfterMutation(
      interaction,
      res,
      `<@${targetUserId}> odadan çıkarıldı ve özel izni kaldırıldı.`,
    );
    return true;
  }

  if (action === 'ban') {
    const res = await client.rooms.banUser(
      interaction.guild,
      room.channelId,
      interaction.user.id,
      targetUserId,
    );
    await syncPanelsAfterMutation(
      interaction,
      res,
      `<@${targetUserId}> odadan engellendi ve ses kanalındaysa bağlantısı kesildi.`,
    );
    return true;
  }

  if (action === 'unban') {
    const res = await client.rooms.unbanUser(
      interaction.guild,
      room.channelId,
      interaction.user.id,
      targetUserId,
    );
    await syncPanelsAfterMutation(
      interaction,
      res,
      `<@${targetUserId}> kullanıcısının oda engeli kaldırıldı.`,
    );
    return true;
  }

  if (action === 'mod_add') {
    const res = await client.rooms.addModerator(
      interaction.guild,
      room.channelId,
      interaction.user.id,
      targetUserId,
    );
    await syncPanelsAfterMutation(
      interaction,
      res,
      `<@${targetUserId}> bu locaya **moderatör** olarak eklendi! Artık oda kontrol panelini yönetebilir.`,
    );
    return true;
  }

  if (action === 'mod_remove') {
    const res = await client.rooms.removeModerator(
      interaction.guild,
      room.channelId,
      interaction.user.id,
      targetUserId,
    );
    await syncPanelsAfterMutation(
      interaction,
      res,
      `<@${targetUserId}> loca moderatörlüğünden çıkarıldı.`,
    );
    return true;
  }

  if (action === 'transfer') {
    const res = await client.rooms.transferOwnership(
      interaction.guild,
      room.channelId,
      interaction.user.id,
      targetUserId,
    );
    await syncPanelsAfterMutation(
      interaction,
      res,
      `Oda sahipliği <@${targetUserId}> kullanıcısına devredildi!`,
    );
    if (res.ok) {
      void dispatchAuditLog(client, interaction.guild.id, {
        title: '👑 Özel Oda Devredildi',
        description: `<@${interaction.user.id}> üyesi <#${res.room.channelId}> (\`${res.room.channelName}\`) locasını <@${targetUserId}> kullanıcısına devretti.`,
        color: UI_COLORS.gold,
      });
    }
    return true;
  }

  return true;
}

export async function handleRoomModal(interaction: ModalSubmitInteraction): Promise<boolean> {
  const [namespace, action, channelId] = interaction.customId.split(':');
  if (namespace !== 'oda-modal') return false;

  if (!interaction.inGuild() || !interaction.guild || !channelId) return true;
  const client = interaction.client as VisoClient;

  if (action === 'rename') {
    const newName = interaction.fields.getTextInputValue('name');
    const res = await client.rooms.renameRoom(
      interaction.guild,
      channelId,
      interaction.user.id,
      newName,
    );
    await syncPanelsAfterMutation(
      interaction,
      res,
      res.ok ? `Oda ismi **${res.room.channelName}** olarak güncellendi.` : '',
    );
    return true;
  }

  if (action === 'limit') {
    const rawLimit = interaction.fields.getTextInputValue('limit').trim();
    const parsed = Number(rawLimit);
    const res = await client.rooms.setUserLimit(
      interaction.guild,
      channelId,
      interaction.user.id,
      parsed,
    );
    await syncPanelsAfterMutation(
      interaction,
      res,
      res.ok
        ? `Kullanıcı limiti **${res.room.userLimit === 0 ? 'Limitsiz' : `${res.room.userLimit} kişi`}** olarak güncellendi.`
        : '',
    );
    return true;
  }

  return true;
}
