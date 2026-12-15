import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
} from 'discord.js';
import { ECONOMY_CONFIG } from '../config/economy.js';
import type {
  BlindBuddyConfig,
  GazetteConfig,
  GuildSettings,
  VibeCheckConfig,
  WordleConfig,
} from '../db/types.js';
import { UI_COLORS } from './ui.js';

export type HelpTab = 'economy' | 'rooms' | 'shop' | 'social' | 'admin';

function sep(divider = true): SeparatorBuilder {
  return new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(divider);
}

const HELP_TAB_CONTENT: Record<HelpTab, { title: string; color: number; lines: string[] }> = {
  economy: {
    title: '💎 Ekonomi, Rep & Profil',
    color: UI_COLORS.gold,
    lines: [
      `• \`/günlük\` — Her gün **+${ECONOMY_CONFIG.daily.basePoints} ${ECONOMY_CONFIG.currencyName}** *(7. günde +${ECONOMY_CONFIG.daily.milestoneBonusPoints} bonus · 🔔 DM seri hatırlatıcı)*`,
      `• \`/rep\` veya mesaja \`+1\` / \`+rep\` yanıtı — **+1 Rep** & **+${ECONOMY_CONFIG.rep.recipientVisoPoints} ${ECONOMY_CONFIG.currencyName}**`,
      `• \`/rep-kart\` — Rep aldığında görünen özel fotoğraf, renk ve mesaj kartını tasarla`,
      `• \`/profil\` *(veya sağ tık → **VisoProfil Gör**)* — Rütbe, aktif ayrıcalıklar, rozetler ve puan geçmişi`,
      `• \`/rozetler\` — Aktivitenle pasif olarak açılan 12 başarım rozetini gör`,
      `• \`/sıralama\` — Rep, ${ECONOMY_CONFIG.currencyName}, Günlük Seri ve Ses liderlik tablosu`,
      `• **Tatlı Saat:** Sadece ana sohbette aynı dakika içinde 3 kişi konuşursa %8 şansla başlar (**+${ECONOMY_CONFIG.happyHour.rewardPoints} VP**)`,
    ],
  },
  rooms: {
    title: '🎙️ Özel Localar & Ses Aktiviteleri',
    color: UI_COLORS.cyan,
    lines: [
      `• \`/ses\` — Toplam ses süreni, ödül ilerlemeni ve canlı ses odalarını gör`,
      `• **Ses Ödülü:** Kulaklık açık en az 2 kişiyle her **15 dk → +2 VP** · Saat başı **Ses Happy Hour (+5 VP)**`,
      `• \`/oda aç\` — En az **${ECONOMY_CONFIG.privateRooms.minRepRequired} Rep** ile sana özel süreli ses locası kirala`,
      `• \`/oda panel\` — Sahibi veya **moderatörü** olduğun locayı yönet, şablon kaydet/yükle`,
      `• \`/oda uzat\` · \`/oda kapı-çal\` — Süre uzat veya kilitli bir locaya katılma isteği gönder`,
      `• **Loca Moderatörleri:** Paneldeki **🛡️ Moderatörler** butonuyla 5 arkadaşa kadar yönetim yetkisi ver`,
    ],
  },
  shop: {
    title: '🛒 Mağaza, Visored Star & Özel Rol',
    color: UI_COLORS.purple,
    lines: [
      `• \`/mağaza\` — Kişisel mağaza vitrini, aktif indirimler, envanter & **🔄 Oto-Yenile** ayarları`,
      `• **🌟 Visored Star:** \`${ECONOMY_CONFIG.shop.defaultSpecialRolePrice} VP / 30 Gün\` — Aylık prestij VIP rolü`,
      `• **👑 Kişisel Özel Rol:** \`${ECONOMY_CONFIG.shop.defaultCustomRolePrice} VP / 30 Gün\` *(sadece Visored Star)* — Gradyan + Rol İkonu!`,
      `• \`/özel-rol\` — Kişisel özel rolünü oluştur, düzenle, durumunu gör veya sil`,
      `• **🎨 Renk Rolleri:** \`${ECONOMY_CONFIG.shop.defaultColorPrice} VP / 30 Gün\` · **🖼️ Resim:** \`${ECONOMY_CONFIG.shop.defaultAttachFilesPrice} VP\` · **✨ Sticker:** \`${ECONOMY_CONFIG.shop.defaultExternalStickersPrice} VP\``,
    ],
  },
  social: {
    title: '🎪 Etkinlikler, Gazete, Eşleşme & Vibe',
    color: UI_COLORS.emerald,
    lines: [
      `• **Otomatik Etkinlikler:** Her 30 dk'da Sayı Tahmini, Kelime Karıştırma, Hızlı Matematik veya Bilgi Yarışması`,
      `• \`/gazete\` — Haftalık **VisoGazete** sunucu magazin bülteni & kişisel haftalık karnen`,
      `• \`/haftanın-yıldızları\` — Mesaj, Ses, Rep ve Etkinlik haftalık şampiyonluk yarışı`,
      `• \`/eslesme\` — **Haftalık Rastgele Eşleşme (Blind Buddy)** — bot-doğrulamalı ortak görev (**+${ECONOMY_CONFIG.blindBuddy.defaultRewardPoints} VP**)`,
      `• \`/vibe\` — **Akşam Vibe Check** ruh hali barometresi (**+${ECONOMY_CONFIG.vibeCheck.defaultRewardPoints} VP/gün**)`,
      `• \`/wordle\` — **Günlük Türkçe Wordle** (tüm sunucu aynı 5 harfli kelime, spoiler'sız paylaşım & sıralama)`,
      `• **⭐ Starboard:** Çok yıldız alan efsane mesajlar arşivlenir (**+${ECONOMY_CONFIG.starboard.defaultRewardPoints} VP**)`,
    ],
  },
  admin: {
    title: '⚙️ Yönetici & Kurulum Komutları',
    color: UI_COLORS.amber,
    lines: [
      `• \`/mağaza-ayar\` *(indirim dahil)* · \`/oda-ayar\` · \`/etkinlik-ayar\` *(sessiz saat & ölü kanal)* · \`/etkinlik\``,
      `• \`/rep-ayar\` · \`/ses-ayar\` · \`/hoşgeldin-ayar\` · \`/starboard-ayar\` · \`/denetim-ayar\``,
      `• \`/haftalık-ayar\` · \`/gazete-ayar\` *(arşiv dahil)* · \`/eslesme-ayar\` · \`/vibe-ayar\` · \`/wordle-ayar\``,
      `• \`/ping\` — Bot gecikmesi, uptime, RAM ve aktif loca durumu`,
      `• Aşağıdaki **🩺 Kurulum Kontrolü** butonuyla tüm sistemlerin kanal durumunu tek tıkla denetleyebilirsin.`,
    ],
  },
};

export function buildHelpCard(params: {
  activeTab: HelpTab;
  guildName?: string;
  isAdmin?: boolean;
}): ContainerBuilder {
  const { activeTab, guildName, isAdmin } = params;
  const tab = HELP_TAB_CONTENT[activeTab];

  const container = new ContainerBuilder()
    .setAccentColor(tab.color)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `## 📖 VisoBot Yardım Merkezi`,
          guildName
            ? `**${guildName}** için tüm sistemler ve komut rehberi — **${tab.title}**`
            : `Tüm sistemler ve komut rehberi — **${tab.title}**`,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(tab.lines.join('\n')))
    .addSeparatorComponents(sep(false))
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId('yardim:tab:economy')
          .setLabel('Ekonomi & Rep')
          .setEmoji('💎')
          .setStyle(activeTab === 'economy' ? ButtonStyle.Primary : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId('yardim:tab:rooms')
          .setLabel('Localar & Ses')
          .setEmoji('🎙️')
          .setStyle(activeTab === 'rooms' ? ButtonStyle.Primary : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId('yardim:tab:shop')
          .setLabel('Mağaza')
          .setEmoji('🛒')
          .setStyle(activeTab === 'shop' ? ButtonStyle.Primary : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId('yardim:tab:social')
          .setLabel('Etkinlik & Sosyal')
          .setEmoji('🎪')
          .setStyle(activeTab === 'social' ? ButtonStyle.Primary : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId('yardim:tab:admin')
          .setLabel('Yönetici')
          .setEmoji('⚙️')
          .setStyle(activeTab === 'admin' ? ButtonStyle.Primary : ButtonStyle.Secondary),
      ),
    );

  if (activeTab === 'admin' && isAdmin) {
    container.addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId('yardim:health')
          .setLabel('Kurulum Kontrolü')
          .setEmoji('🩺')
          .setStyle(ButtonStyle.Success),
      ),
    );
  }

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      '-# Aşağıdaki sekmelerden tüm özellikleri keşfedebilirsin • VisoBot Entertainment',
    ),
  );

  return container;
}

export function buildSetupHealthCard(params: {
  settings: GuildSettings;
  gazette: GazetteConfig;
  buddy: BlindBuddyConfig;
  vibe: VibeCheckConfig;
  wordle: WordleConfig;
  activeRoomsCount: number;
}): ContainerBuilder {
  const { settings, gazette, buddy, vibe, wordle, activeRoomsCount } = params;
  const ch = (id: string | null, hint: string) =>
    id ? `✅ <#${id}>` : `⚠️ Ayarlı değil (\`${hint}\`)`;

  const lines = [
    `> 💬 **Ana Sohbet:** ${ch(settings.mainChatChannelId, '/mağaza-ayar sohbet-kanalı')}`,
    `> 🛒 **Sabit Mağaza:** ${ch(settings.shopChannelId, '/mağaza-ayar mağaza-kanalı')}`,
    `> 🎙️ **Loca Kategorisi:** ${ch(settings.roomCategoryId, '/oda-ayar kategori')} *(Aktif loca: \`${activeRoomsCount}\`)*`,
    `> 🎪 **Etkinlik Kanalı:** ${ch(settings.eventChannelId, '/etkinlik-ayar kanal')}`,
    `> 👋 **Hoş Geldin:** ${ch(settings.welcomeChannelId, '/hoşgeldin-ayar hoşgeldin')}`,
    `> 🚀 **Boost Duyuru:** ${ch(settings.boostChannelId, '/hoşgeldin-ayar boost')}`,
    `> ⭐ **Starboard:** ${ch(settings.starboardChannelId, '/starboard-ayar ayarla')}`,
    `> 🏆 **Haftanın Yıldızları:** ${ch(settings.weeklyChannelId, '/haftalık-ayar ayarla')}`,
    `> 🗞️ **VisoGazete:** ${ch(gazette.channelId, '/gazete-ayar takvim')}`,
    `> 🤝 **Haftalık Eşleşme:** ${ch(buddy.channelId, '/eslesme-ayar ayarla')}`,
    `> 🌡️ **Akşam Vibe Check:** ${ch(vibe.channelId, '/vibe-ayar ayarla')}`,
    `> 🟩 **Günlük Wordle:** ${ch(wordle.channelId, '/wordle-ayar ayarla')}`,
    `> 🛡️ **Denetim Logu:** ${ch(settings.auditLogChannelId, '/denetim-ayar kanal')}`,
  ];

  const configured = [
    settings.mainChatChannelId,
    settings.shopChannelId,
    settings.roomCategoryId,
    settings.eventChannelId,
    settings.welcomeChannelId,
    settings.boostChannelId,
    settings.starboardChannelId,
    settings.weeklyChannelId,
    gazette.channelId,
    buddy.channelId,
    vibe.channelId,
    wordle.channelId,
    settings.auditLogChannelId,
  ].filter(Boolean).length;

  return new ContainerBuilder()
    .setAccentColor(configured === 13 ? UI_COLORS.emerald : UI_COLORS.amber)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `## 🩺 Sunucu Kurulum Kontrolü`,
          `Toplam **${configured} / 13** sistem kanalı yapılandırılmış:`,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(lines.join('\n')))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '-# Eksik görünen sistemleri yanındaki komutla tek seferde ayarlayabilirsin.',
      ),
    );
}
