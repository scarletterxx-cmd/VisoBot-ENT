import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  StringSelectMenuBuilder,
  TextDisplayBuilder,
  ThumbnailBuilder,
  UserSelectMenuBuilder,
} from 'discord.js';
import { ECONOMY_CONFIG } from '../config/economy.js';
import type { GuildSettings } from '../services/engagementService.js';
import type { PrivateRoom } from '../services/privateRoomService.js';
import { UI_COLORS } from './ui.js';

function sep(divider = true): SeparatorBuilder {
  return new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(divider);
}

export function buildRoomShopCard(params: {
  userId: string;
  repCount: number;
  visoPoints: number;
  settings: GuildSettings;
}): ContainerBuilder {
  const { settings, repCount, visoPoints } = params;
  const repMet = repCount >= settings.roomMinRep;
  const categoryStatus = settings.roomCategoryId
    ? `<#${settings.roomCategoryId}>`
    : '`Ayarlanmamış (/oda-ayar kategori)`';

  const container = new ContainerBuilder()
    .setAccentColor(repMet ? UI_COLORS.brand : UI_COLORS.amber)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `## 🎙️ Özel Oda Mağazası`,
          `Sana özel kilitlenebilir, gizlenebilir ve süresi boyunca **asla silinmeyen** özel ses kanalı kirala!`,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `> ⭐ **Rep Gereksinimi:** \`${repCount} / ${settings.roomMinRep}\` ${repMet ? '✅ Uygun (Rep harcanmaz)' : '❌ Yetersiz'}`,
          `> 💎 **Bakiyen:** \`${visoPoints} ${ECONOMY_CONFIG.currencyName}\``,
          `> 📁 **Oda Kategorisi:** ${categoryStatus}`,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep(false))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `**📦 Süre Paketleri**`,
          `• **1 Günlük:** \`${settings.roomPrice1d} ${ECONOMY_CONFIG.currencyName}\``,
          `• **7 Günlük:** \`${settings.roomPrice7d} ${ECONOMY_CONFIG.currencyName}\``,
          `• **30 Günlük:** \`${settings.roomPrice30d} ${ECONOMY_CONFIG.currencyName}\``,
        ].join('\n'),
      ),
    )
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId('oda-buy:1')
          .setLabel(`1 Gün (${settings.roomPrice1d} VP)`)
          .setEmoji('⚡')
          .setStyle(ButtonStyle.Primary)
          .setDisabled(!repMet || visoPoints < settings.roomPrice1d || !settings.roomCategoryId),
        new ButtonBuilder()
          .setCustomId('oda-buy:7')
          .setLabel(`7 Gün (${settings.roomPrice7d} VP)`)
          .setEmoji('🔥')
          .setStyle(ButtonStyle.Success)
          .setDisabled(!repMet || visoPoints < settings.roomPrice7d || !settings.roomCategoryId),
        new ButtonBuilder()
          .setCustomId('oda-buy:30')
          .setLabel(`30 Gün (${settings.roomPrice30d} VP)`)
          .setEmoji('👑')
          .setStyle(ButtonStyle.Success)
          .setDisabled(!repMet || visoPoints < settings.roomPrice30d || !settings.roomCategoryId),
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '-# Odalar boş kalsa bile süresi dolana kadar silinmez. Süreyi `/oda uzat` ile uzatabilirsin.',
      ),
    );

  return container;
}

export function buildRoomControlPanel(
  room: PrivateRoom,
  ownerAvatarUrl?: string,
  options?: { memberCount?: number },
): ContainerBuilder {
  const expiresUnix = Math.floor(room.expiresAt / 1000);
  const lockLabel = room.isLocked ? '🔒 Kilitli' : '🔓 Açık';
  const visibilityLabel = room.isHidden ? '🙈 Gizli' : '👁️ Herkese Açık';
  const limitLabel = room.userLimit === 0 ? 'Limitsiz' : `${room.userLimit} kişi`;
  const liveMemberBadge =
    options?.memberCount !== undefined
      ? `  •  🎧 **İçeride:** \`${options.memberCount} kişi\``
      : '';
  const moderatorLabel =
    room.moderatorUserIds.length > 0
      ? room.moderatorUserIds.map((id) => `<@${id}>`).join(', ')
      : '`Yok`';

  const headerLines = [
    `## 🎛️ Özel Oda Kontrol Paneli`,
    `<#${room.channelId}> kanalı için yönetim merkezi`,
  ];

  const container = new ContainerBuilder().setAccentColor(
    room.isLocked ? UI_COLORS.rose : room.isHidden ? UI_COLORS.purple : UI_COLORS.brand,
  );

  if (ownerAvatarUrl) {
    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(headerLines.join('\n')))
        .setThumbnailAccessory(new ThumbnailBuilder().setURL(ownerAvatarUrl)),
    );
  } else {
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(headerLines.join('\n')));
  }

  container
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `> 👑 **Oda Sahibi:** <@${room.ownerId}>`,
          `> 🛡️ **Moderatörler (${room.moderatorUserIds.length}/${ECONOMY_CONFIG.privateRooms.maxModerators}):** ${moderatorLabel}`,
          `> 🏷️ **Oda İsmi:** \`${room.channelName}\``,
          `> 📊 **Durum:** ${lockLabel}  •  ${visibilityLabel}  •  👥 **Limit:** \`${limitLabel}\`${liveMemberBadge}`,
          `> 🔑 **Özel İzinli:** \`${room.allowedUserIds.length}\`  •  🚫 **Engellenen:** \`${room.bannedUserIds.length}\``,
          `> ⏳ **Bitiş Süresi:** <t:${expiresUnix}:R> (<t:${expiresUnix}:f>)`,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep(false))
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`oda:rename:${room.channelId}`)
          .setLabel('Oda İsmini Değiştir')
          .setEmoji('📝')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`oda:limit:${room.channelId}`)
          .setLabel('Kullanıcı Limiti')
          .setEmoji('👥')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`oda:lock:${room.channelId}`)
          .setLabel(room.isLocked ? 'Kilidi Aç' : 'Odayı Kilitle')
          .setEmoji('🔒')
          .setStyle(room.isLocked ? ButtonStyle.Primary : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`oda:hide:${room.channelId}`)
          .setLabel(room.isHidden ? 'Herkese Açık' : 'Gizle')
          .setEmoji('👁️')
          .setStyle(room.isHidden ? ButtonStyle.Primary : ButtonStyle.Secondary),
      ),
    )
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`oda:memberlist:${room.channelId}:0:open`)
          .setLabel(`Kişi Listesi (${room.allowedUserIds.length})`)
          .setEmoji('📋')
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId(`oda:banmenu:${room.channelId}`)
          .setLabel('Kullanıcı Engelle')
          .setEmoji('🚫')
          .setStyle(ButtonStyle.Danger),
        new ButtonBuilder()
          .setCustomId(`oda:modmenu:${room.channelId}`)
          .setLabel('Moderatörler')
          .setEmoji('🛡️')
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(`oda:transfer:${room.channelId}`)
          .setLabel('Sahipliği Devret')
          .setEmoji('👑')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`oda:delete_ask:${room.channelId}`)
          .setLabel('Odayı Sil')
          .setEmoji('🗑️')
          .setStyle(ButtonStyle.Danger),
      ),
    )
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`oda:extend_menu:${room.channelId}`)
          .setLabel('Süreyi Uzat')
          .setEmoji('⏳')
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId(`oda:save_preset:${room.channelId}`)
          .setLabel('Şablon Kaydet')
          .setEmoji('💾')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`oda:apply_preset:${room.channelId}`)
          .setLabel('Şablon Yükle')
          .setEmoji('♻️')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`oda:refresh:${room.channelId}`)
          .setLabel('Paneli Yenile')
          .setEmoji('🔄')
          .setStyle(ButtonStyle.Secondary),
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '-# Bu panel oda sahibi ve moderatörleri tarafından kullanılabilir. Süre uzatma, moderatör yönetimi, devir ve silme yalnızca oda sahibine aittir.',
      ),
    );

  return container;
}

export function buildRoomExtendCard(params: {
  room: PrivateRoom;
  visoPoints: number;
  settings: GuildSettings;
}): ContainerBuilder {
  const { room, visoPoints, settings } = params;
  const expiresUnix = Math.floor(room.expiresAt / 1000);

  return new ContainerBuilder()
    .setAccentColor(UI_COLORS.emerald)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          '### ⏳ Özel Oda Süresini Uzat',
          `<#${room.channelId}> (\`${room.channelName}\`) için ek süre paketi seç:`,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `> ⏳ **Mevcut Bitiş:** <t:${expiresUnix}:R> (<t:${expiresUnix}:f>)`,
          `> 💎 **Bakiyen:** \`${visoPoints} ${ECONOMY_CONFIG.currencyName}\``,
        ].join('\n'),
      ),
    )
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`oda:extend_buy:1:${room.channelId}`)
          .setLabel(`+1 Gün (${settings.roomPrice1d} VP)`)
          .setEmoji('⚡')
          .setStyle(ButtonStyle.Primary)
          .setDisabled(visoPoints < settings.roomPrice1d),
        new ButtonBuilder()
          .setCustomId(`oda:extend_buy:7:${room.channelId}`)
          .setLabel(`+7 Gün (${settings.roomPrice7d} VP)`)
          .setEmoji('🔥')
          .setStyle(ButtonStyle.Success)
          .setDisabled(visoPoints < settings.roomPrice7d),
        new ButtonBuilder()
          .setCustomId(`oda:extend_buy:30:${room.channelId}`)
          .setLabel(`+30 Gün (${settings.roomPrice30d} VP)`)
          .setEmoji('👑')
          .setStyle(ButtonStyle.Success)
          .setDisabled(visoPoints < settings.roomPrice30d),
      ),
    );
}

export const ROOM_MEMBER_LIST_PAGE_SIZE = 8;

export interface RoomMemberListItem {
  id: string;
  label: string;
  inVoice: boolean;
}

export function buildRoomMemberListCard(params: {
  room: PrivateRoom;
  items: RoomMemberListItem[];
  page: number;
  notice?: string;
}): ContainerBuilder {
  const { room, items, notice } = params;
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / ROOM_MEMBER_LIST_PAGE_SIZE));
  const safePage = Math.max(0, Math.min(params.page, totalPages - 1));
  const start = safePage * ROOM_MEMBER_LIST_PAGE_SIZE;
  const pageItems = items.slice(start, start + ROOM_MEMBER_LIST_PAGE_SIZE);

  const listLines =
    pageItems.length > 0
      ? pageItems.map(
          (item, idx) =>
            `> **${start + idx + 1}.** <@${item.id}> — \`${item.label}\`${item.inVoice ? ' *(🎧 Odada)*' : ''}`,
        )
      : ['> -# Henüz listede özel izinli üye yok. Aşağıdaki menüden üye ekleyebilirsin.'];

  const headerLines = [
    `### 📋 Özel Oda Kişi Listesi`,
    `<#${room.channelId}> (\`${room.channelName}\`) odasına özel izinli üyeler`,
    `> 👥 **Toplam:** \`${total} kişi\`  •  📄 **Sayfa:** \`${safePage + 1} / ${totalPages}\``,
  ];

  if (notice) {
    headerLines.push('', notice);
  }

  const container = new ContainerBuilder()
    .setAccentColor(UI_COLORS.emerald)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(headerLines.join('\n')))
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(listLines.join('\n')))
    .addSeparatorComponents(sep(false))
    .addActionRowComponents(
      new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(
        new UserSelectMenuBuilder()
          .setCustomId(`oda-select:list_add:${room.channelId}:${safePage}`)
          .setPlaceholder('➕ Listeye üye ekle (1–10 kişi seçilebilir)')
          .setMinValues(1)
          .setMaxValues(10),
      ),
    );

  if (pageItems.length > 0) {
    container.addActionRowComponents(
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`oda-select:list_remove:${room.channelId}:${safePage}`)
          .setPlaceholder('🗑️ Bu sayfadaki üyelerden sil / odadan çıkar')
          .setMinValues(1)
          .setMaxValues(pageItems.length)
          .addOptions(
            pageItems.map((item) => ({
              label: item.label.slice(0, 100),
              value: item.id,
              description: item.inVoice
                ? 'Şu an odada • Silinirse çıkarılır'
                : 'Listeden sil (özel izni kaldır)',
              emoji: item.inVoice ? '🎧' : '🗑️',
            })),
          ),
      ),
    );
  }

  container
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`oda:memberlist:${room.channelId}:${Math.max(0, safePage - 1)}:prev`)
          .setLabel('Önceki')
          .setEmoji('◀️')
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(safePage <= 0),
        new ButtonBuilder()
          .setCustomId(`oda:memberlist:${room.channelId}:${safePage}:refresh`)
          .setLabel('Yenile')
          .setEmoji('🔄')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(
            `oda:memberlist:${room.channelId}:${Math.min(totalPages - 1, safePage + 1)}:next`,
          )
          .setLabel('Sonraki')
          .setEmoji('▶️')
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(safePage >= totalPages - 1),
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '-# Eklenen üyeler odayı görebilir ve kilitli olsa bile katılabilir. Silinen üyenin izni kaldırılır ve odadaysa çıkarılır.',
      ),
    );

  return container;
}

export function buildRoomKickPickerCard(
  room: PrivateRoom,
  inRoomMembers: Array<{ id: string; label: string }>,
): ContainerBuilder {
  const container = new ContainerBuilder()
    .setAccentColor(UI_COLORS.amber)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent('### ➖ Odadan Kullanıcı Çıkar'))
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        inRoomMembers.length > 0
          ? `Şu an odada bulunan **${inRoomMembers.length}** üye aşağıda listelendi. Hızlıca seçebilir veya alttan tüm sunucudan üye arayabilirsin.`
          : 'Ses kanalından çıkarmak (ve özel iznini kaldırmak) istediğin üyeyi aşağıdan seç.',
      ),
    );

  if (inRoomMembers.length > 0) {
    container.addActionRowComponents(
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`oda-select:kick_live:${room.channelId}`)
          .setPlaceholder('🎧 Şu an odada bulunan üyeyi hızlıca seç')
          .setMinValues(1)
          .setMaxValues(1)
          .addOptions(
            inRoomMembers.slice(0, 25).map((member) => ({
              label: member.label.slice(0, 100),
              value: member.id,
              description: 'Şu an bu ses kanalında bağlı',
              emoji: '🎧',
            })),
          ),
      ),
    );
  }

  container.addActionRowComponents(
    new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(
      new UserSelectMenuBuilder()
        .setCustomId(`oda-select:kick:${room.channelId}`)
        .setPlaceholder('Sunucudan başka bir kullanıcı seç (özel izni kaldır)')
        .setMinValues(1)
        .setMaxValues(1),
    ),
  );

  return container;
}

export function buildRoomExpiryWarningCard(room: PrivateRoom): ContainerBuilder {
  const expiresUnix = Math.floor(room.expiresAt / 1000);
  return new ContainerBuilder()
    .setAccentColor(UI_COLORS.amber)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          '### ⏳ Özel Oda Süresi Dolmak Üzere!',
          `<@${room.ownerId}>, <#${room.channelId}> (\`${room.channelName}\`) locanın süresi <t:${expiresUnix}:R> dolacak ve otomatik olarak silinecek!`,
        ].join('\n'),
      ),
    )
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`oda:extend_menu:${room.channelId}`)
          .setLabel('Hemen Süreyi Uzat')
          .setEmoji('⏳')
          .setStyle(ButtonStyle.Success),
      ),
    );
}

export function buildRoomKnockRequestCard(params: {
  room: PrivateRoom;
  requesterId: string;
  requesterName: string;
}): ContainerBuilder {
  return new ContainerBuilder()
    .setAccentColor(UI_COLORS.cyan)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          '### 🚪 Kapı Çalınıyor!',
          `**${params.requesterName}** (<@${params.requesterId}>) kilitli olan <#${params.room.channelId}> odasına katılmak için izin istiyor.`,
        ].join('\n'),
      ),
    )
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`oda:knock_accept:${params.room.channelId}:${params.requesterId}`)
          .setLabel('Kabul Et (İzin Ver)')
          .setEmoji('✅')
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId(`oda:knock_reject:${params.room.channelId}:${params.requesterId}`)
          .setLabel('Reddet')
          .setEmoji('❌')
          .setStyle(ButtonStyle.Danger),
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '-# Oda sahibi veya moderatörler bu isteği onaylayabilir.',
      ),
    );
}

export function buildRoomKnockPickerCard(lockedRooms: PrivateRoom[]): ContainerBuilder {
  const container = new ContainerBuilder()
    .setAccentColor(UI_COLORS.cyan)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent('### 🚪 Kilitli Odaya Kapı Çal'))
    .addSeparatorComponents(sep());

  if (lockedRooms.length === 0) {
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        'Şu anda kapı çalınabilecek kilitli (görünür) bir özel loca bulunmuyor.',
      ),
    );
    return container;
  }

  container
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        'Katılma isteği göndermek istediğin kilitli özel locayı aşağıdan seç:',
      ),
    )
    .addActionRowComponents(
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId('oda-knock:select')
          .setPlaceholder('🚪 Kapısını çalmak istediğin odayı seç')
          .setMinValues(1)
          .setMaxValues(1)
          .addOptions(
            lockedRooms.slice(0, 25).map((r) => ({
              label: r.channelName.slice(0, 100),
              value: r.channelId,
              description: `Limit: ${r.userLimit === 0 ? 'Limitsiz' : `${r.userLimit} kişi`}`,
              emoji: '🔒',
            })),
          ),
      ),
    );

  return container;
}

export function buildRoomUserSelectCard(params: {
  title: string;
  description: string;
  customId: string;
  placeholder: string;
  color?: number;
}): ContainerBuilder {
  return new ContainerBuilder()
    .setAccentColor(params.color ?? UI_COLORS.brand)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`### ${params.title}`))
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(params.description))
    .addActionRowComponents(
      new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(
        new UserSelectMenuBuilder()
          .setCustomId(params.customId)
          .setPlaceholder(params.placeholder)
          .setMinValues(1)
          .setMaxValues(1),
      ),
    );
}

export function buildRoomBanPickerCard(
  room: PrivateRoom,
  bannedLabels: Array<{ id: string; label: string }>,
): ContainerBuilder {
  const container = new ContainerBuilder()
    .setAccentColor(UI_COLORS.rose)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`### 🚫 Engelleme Yönetimi`))
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        bannedLabels.length > 0
          ? `Odadan engellemek istediğin üyeyi seç veya aşağıdaki listeden mevcut bir engeli kaldır.\n> **Engelli Üye Sayısı:** \`${bannedLabels.length}\``
          : 'Odadan engellemek istediğin üyeyi aşağıdan seç. Engellenen üye odayı göremez ve katılamaz.',
      ),
    )
    .addActionRowComponents(
      new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(
        new UserSelectMenuBuilder()
          .setCustomId(`oda-select:ban:${room.channelId}`)
          .setPlaceholder('Engellenecek kullanıcıyı seç')
          .setMinValues(1)
          .setMaxValues(1),
      ),
    );

  if (bannedLabels.length > 0) {
    container.addActionRowComponents(
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`oda-select:unban:${room.channelId}`)
          .setPlaceholder('Engeli kaldırılacak kullanıcıyı seç')
          .setMinValues(1)
          .setMaxValues(1)
          .addOptions(
            bannedLabels.slice(0, 25).map((item) => ({
              label: item.label.slice(0, 100),
              value: item.id,
              description: `Kullanıcı ID: ${item.id}`,
              emoji: '🔓',
            })),
          ),
      ),
    );
  }

  return container;
}

export function buildRoomModeratorPickerCard(
  room: PrivateRoom,
  modLabels: Array<{ id: string; label: string }>,
): ContainerBuilder {
  const maxMods = ECONOMY_CONFIG.privateRooms.maxModerators;
  const modMentions =
    modLabels.length > 0 ? modLabels.map((m) => `<@${m.id}>`).join(', ') : '`Henüz moderatör yok`';

  const container = new ContainerBuilder()
    .setAccentColor(UI_COLORS.brand)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent('### 🛡️ Loca Moderatör Yönetimi'))
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          'Moderatörler; **isim, limit, kilit/gizlilik** ve **kullanıcı ekleme/çıkarma/engelleme** işlemlerini kontrol panelinden yönetebilir.',
          '-# Moderatör ekleme/çıkarma, sahipliği devretme ve odayı silme yalnızca oda sahibine aittir.',
          '',
          `> 🛡️ **Mevcut Moderatörler (${modLabels.length}/${maxMods}):** ${modMentions}`,
        ].join('\n'),
      ),
    )
    .addActionRowComponents(
      new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(
        new UserSelectMenuBuilder()
          .setCustomId(`oda-select:mod_add:${room.channelId}`)
          .setPlaceholder(
            modLabels.length >= maxMods
              ? `Moderatör limiti doldu (${maxMods}/${maxMods})`
              : 'Moderatör olarak eklenecek kullanıcıyı seç',
          )
          .setMinValues(1)
          .setMaxValues(1)
          .setDisabled(modLabels.length >= maxMods),
      ),
    );

  if (modLabels.length > 0) {
    container.addActionRowComponents(
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`oda-select:mod_remove:${room.channelId}`)
          .setPlaceholder('Moderatörlükten çıkarılacak kullanıcıyı seç')
          .setMinValues(1)
          .setMaxValues(1)
          .addOptions(
            modLabels.slice(0, 25).map((item) => ({
              label: item.label.slice(0, 100),
              value: item.id,
              description: `Kullanıcı ID: ${item.id}`,
              emoji: '❌',
            })),
          ),
      ),
    );
  }

  return container;
}

export function buildRoomDeleteConfirmCard(room: PrivateRoom): ContainerBuilder {
  return new ContainerBuilder()
    .setAccentColor(UI_COLORS.rose)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `### 🗑️ Odayı Silmek İstediğine Emin misin?`,
          `<#${room.channelId}> (\`${room.channelName}\`) kanalı kalıcı olarak silinecek ve kalan süre iade edilmeyecektir.`,
        ].join('\n'),
      ),
    )
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`oda:delete_confirm:${room.channelId}`)
          .setLabel('Evet, Odayı Sil')
          .setEmoji('🗑️')
          .setStyle(ButtonStyle.Danger),
      ),
    );
}

export function buildRoomConfigCard(settings: GuildSettings): ContainerBuilder {
  const categoryText = settings.roomCategoryId
    ? `<#${settings.roomCategoryId}>`
    : '`Ayarlı değil (/oda-ayar kategori)`';
  const infoChannelText = settings.roomInfoChannelId
    ? `<#${settings.roomInfoChannelId}>`
    : '`Ayarlı değil (/oda-ayar bilgilendirme)`';

  return new ContainerBuilder()
    .setAccentColor(UI_COLORS.brand)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [`## ⚙️ Özel Oda Sistemi Ayarları`, `Sunucu için yapılandırılmış özel oda kuralları:`].join(
          '\n',
        ),
      ),
    )
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `> 📁 **Özel Oda Kategorisi:** ${categoryText}`,
          `> 📢 **Bilgilendirme Kanalı:** ${infoChannelText}`,
          `> ⭐ **Minimum Rep Şartı:** \`${settings.roomMinRep} Rep\` (Harcanmaz, sadece şart)`,
          `> 💎 **1 Günlük Fiyat:** \`${settings.roomPrice1d} ${ECONOMY_CONFIG.currencyName}\``,
          `> 💎 **7 Günlük Fiyat:** \`${settings.roomPrice7d} ${ECONOMY_CONFIG.currencyName}\``,
          `> 💎 **30 Günlük Fiyat:** \`${settings.roomPrice30d} ${ECONOMY_CONFIG.currencyName}\``,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep(false))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '-# Ayarlamak için `/oda-ayar kategori`, `/oda-ayar fiyat` ve `/oda-ayar bilgilendirme` komutlarını kullan.',
      ),
    );
}

export function buildRoomInfoGuideCard(
  settings: GuildSettings,
  guildIconUrl?: string,
): ContainerBuilder {
  const headerText = [
    `# 🎙️ Özel Ses Odaları Rehberi`,
    `Sadece sana özel, kilitlenebilir veya gizli yapabileceğin **süreli özel ses odanı** hemen kirala!`,
  ].join('\n');

  const container = new ContainerBuilder().setAccentColor(UI_COLORS.brand);

  if (guildIconUrl) {
    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(headerText))
        .setThumbnailAccessory(new ThumbnailBuilder().setURL(guildIconUrl)),
    );
  } else {
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(headerText));
  }

  container
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `**📌 Giriş Şartı & Paketler**`,
          `> ⭐ **Minimum Rep:** \`${settings.roomMinRep} Rep\` *(Rep harcanmaz, yalnızca gereksinimdir)*`,
          `> ⚡ **1 Günlük:** \`${settings.roomPrice1d} ${ECONOMY_CONFIG.currencyName}\``,
          `> 🔥 **7 Günlük:** \`${settings.roomPrice7d} ${ECONOMY_CONFIG.currencyName}\``,
          `> 👑 **30 Günlük:** \`${settings.roomPrice30d} ${ECONOMY_CONFIG.currencyName}\``,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep(false))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `**💎 ${ECONOMY_CONFIG.currencyName} & Rep Nasıl Kazanılır?**`,
          `• \`/günlük\` — Her gün **+${ECONOMY_CONFIG.daily.basePoints} ${ECONOMY_CONFIG.currencyName}** *(7. günde +${ECONOMY_CONFIG.daily.milestoneBonusPoints} bonus)*`,
          `• \`/rep\` veya mesaja \`+1\` / \`+rep\` / \`teşekkür\` yanıtı — **+1 Rep** & **+${settings.repRewardPoints} ${ECONOMY_CONFIG.currencyName}**`,
          `• **Tatlı Saat** — Sohbette aynı dakika içinde ${ECONOMY_CONFIG.happyHour.triggerUniqueUsers} kişi konuşursa %${ECONOMY_CONFIG.happyHour.triggerChancePercent} şansla başlar; yazanlara **+${ECONOMY_CONFIG.happyHour.rewardPoints} ${ECONOMY_CONFIG.currencyName}**`,
          `• **Sayı Tahmini & Hızlı Etkinlikler** — Etkinlik sohbetinde kazananlar **+${settings.guessRewardPoints} ${ECONOMY_CONFIG.currencyName}** kazanır`,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep(false))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `**🎛️ Oda Özellikleri**`,
          `• Odalar **boş kalsa bile süresi dolana kadar silinmez**; aynı anda 1 oda sahibi olabilirsin.`,
          `• Panelden isim, limit, kilit, gizlilik, kullanıcı ekleme/çıkarma/engelleme ve devir işlemlerini tek tıkla yönetebilirsin.`,
          `• **Loca Moderatörü** ekleyerek güvendiğin arkadaşlarının da kontrol panelini yönetmesini sağlayabilirsin.`,
        ].join('\n'),
      ),
    )
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId('oda-info:shop')
          .setLabel('Özel Oda Mağazası')
          .setEmoji('🎙️')
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId('oda-info:panel')
          .setLabel('Odamı Yönet')
          .setEmoji('🎛️')
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId('oda-info:profile')
          .setLabel('Rep & Bakiyem')
          .setEmoji('👤')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId('oda-info:knock')
          .setLabel('Kapıyı Çal')
          .setEmoji('🚪')
          .setStyle(ButtonStyle.Secondary),
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '-# Aşağıdaki butonlardan mağazayı açabilir veya `/oda aç` · `/oda panel` · `/oda uzat` komutlarını kullanabilirsin.',
      ),
    );

  return container;
}
