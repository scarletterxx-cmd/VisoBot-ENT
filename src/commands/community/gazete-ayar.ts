import { ChannelType, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import type { VisoClient } from '../../client/VisoClient.js';
import { ECONOMY_CONFIG } from '../../config/economy.js';
import type { GazetteCategoryKey, GazetteTone } from '../../db/types.js';
import {
  ALL_GAZETTE_CATEGORIES,
  GAZETTE_CATEGORY_META,
  GAZETTE_WEEKDAY_LABELS,
} from '../../services/gazetteService.js';
import { parseHexColor } from '../../services/shopService.js';
import type { SlashCommand } from '../../types/command.js';
import { buildGazetteAdminPanelCard, buildGazetteArchiveCard } from '../../utils/gazetteUi.js';
import { buildInfoCard, UI_COLORS, v2Payload } from '../../utils/ui.js';
import { resolveDisplayNames } from '../../utils/userNames.js';

const CATEGORY_CHOICES = ALL_GAZETTE_CATEGORIES.map((key) => ({
  name: `${GAZETTE_CATEGORY_META[key].defaultEmoji} ${GAZETTE_CATEGORY_META[key].defaultTitle}`,
  value: key,
}));

const WEEKDAY_CHOICES = GAZETTE_WEEKDAY_LABELS.map((label, idx) => ({
  name: label,
  value: idx,
}));

export const gazeteAyarCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('gazete-ayar')
    .setDescription('Haftalık VisoGazete kimlik, takvim, köşe ve özel haber ayarlarını yönetir')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName('panel')
        .setDescription('İnteraktif VisoGazete yönetim ve özelleştirme panelini açar'),
    )
    .addSubcommand((sub) =>
      sub
        .setName('kimlik')
        .setDescription(
          'Gazete adı, sloganı, tema rengi, üslubu, kapak görseli ve alt bilgisini düzenler',
        )
        .addStringOption((opt) =>
          opt
            .setName('ad')
            .setDescription('Gazete adı (örn. VisoGazete, ENT Postası)')
            .setMaxLength(50),
        )
        .addStringOption((opt) =>
          opt.setName('slogan').setDescription('Gazete alt başlığı / sloganı').setMaxLength(120),
        )
        .addStringOption((opt) =>
          opt
            .setName('renk')
            .setDescription('Tema rengi HEX (örn. #F59E0B veya #EC4899)')
            .setMaxLength(7),
        )
        .addStringOption((opt) =>
          opt
            .setName('uslup')
            .setDescription('Manşet yazım tonu')
            .addChoices(
              { name: '🗞️ Magazin & Dedikodu', value: 'magazin' },
              { name: '🏛️ Resmi Haber Ajansı', value: 'resmi' },
              { name: '🔥 Kaos & Mizah', value: 'kaos' },
            ),
        )
        .addStringOption((opt) =>
          opt
            .setName('kapak_url')
            .setDescription('Kapak/banner görseli (https://... veya kaldırmak için "kaldir")')
            .setMaxLength(300),
        )
        .addStringOption((opt) =>
          opt
            .setName('alt_bilgi')
            .setDescription('Gazete alt yazısı (sıfırlamak için "kaldir")')
            .setMaxLength(140),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('takvim')
        .setDescription('Yayın kanalı, günü, saati, etiket rolü ve ödül puanını ayarlar')
        .addChannelOption((opt) =>
          opt
            .setName('kanal')
            .setDescription('Gazetenin otomatik basılacağı metin kanalı')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('gun')
            .setDescription('Otomatik yayın günü (TR saati)')
            .addChoices(...WEEKDAY_CHOICES),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('saat')
            .setDescription('Otomatik yayın saati (0-23, TR saati)')
            .setMinValue(0)
            .setMaxValue(23),
        )
        .addRoleOption((opt) =>
          opt.setName('rol').setDescription('Gazete basıldığında etiketlenecek rol'),
        )
        .addBooleanOption((opt) =>
          opt.setName('rol_kaldir').setDescription('Etiketlenecek rolü kaldır'),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('odul')
            .setDescription(
              `Gazeteye çıkan üyelere verilecek ${ECONOMY_CONFIG.currencyName} (0 = ödülsüz)`,
            )
            .setMinValue(0)
            .setMaxValue(1000),
        )
        .addBooleanOption((opt) =>
          opt.setName('aktif').setDescription('Otomatik haftalık yayın açık olsun mu?'),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('kose')
        .setDescription('Bir gazete köşesini aç/kapa veya başlık/emoji/şablonunu özelleştir')
        .addStringOption((opt) =>
          opt
            .setName('kategori')
            .setDescription('Düzenlenecek köşe')
            .addChoices(...CATEGORY_CHOICES)
            .setRequired(true),
        )
        .addBooleanOption((opt) =>
          opt.setName('aktif').setDescription('Bu köşe gazetede yer alsın mı?'),
        )
        .addStringOption((opt) =>
          opt.setName('baslik').setDescription('Özel köşe başlığı').setMaxLength(50),
        )
        .addStringOption((opt) =>
          opt.setName('emoji').setDescription('Özel köşe emojisi').setMaxLength(32),
        )
        .addStringOption((opt) =>
          opt
            .setName('sablon')
            .setDescription('Özel metin şablonu ({user}, {user2}, {value} kullanabilirsin)')
            .setMaxLength(220),
        )
        .addBooleanOption((opt) =>
          opt
            .setName('sifirla')
            .setDescription('Bu köşenin tüm özel metin/emoji ayarlarını sıfırla'),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('haber-ekle')
        .setDescription('Bu haftanın sayısına özel editör haberi / dedikodu ekler')
        .addStringOption((opt) =>
          opt.setName('baslik').setDescription('Haber başlığı').setMaxLength(80).setRequired(true),
        )
        .addStringOption((opt) =>
          opt.setName('icerik').setDescription('Haber metni').setMaxLength(280).setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub.setName('haber-temizle').setDescription('Bekleyen tüm özel editör haberlerini temizler'),
    )
    .addSubcommand((sub) =>
      sub
        .setName('yayinla')
        .setDescription('Bu haftanın VisoGazete sayısını hemen şimdi yayınlar')
        .addBooleanOption((opt) =>
          opt
            .setName('odul_dagit')
            .setDescription('Gazeteye çıkan üyelere VisoPuan ödülü dağıtılsın mı?'),
        )
        .addBooleanOption((opt) =>
          opt
            .setName('haberleri_temizle')
            .setDescription('Yayın sonrası bekleyen özel haberler temizlensin mi?'),
        )
        .addChannelOption((opt) =>
          opt
            .setName('kanal')
            .setDescription('Yalnızca bu baskı için farklı bir kanal seç')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('arsiv')
        .setDescription('Geçmişte yayınlanmış VisoGazete sayılarını görüntüler (Admin Özel)')
        .addIntegerOption((opt) =>
          opt
            .setName('sayi')
            .setDescription('Belirli bir sayı numarası (boş bırakırsan en son baskı açılır)')
            .setMinValue(1)
            .setRequired(false),
        ),
    ),
  cooldown: 3,
  async execute(interaction) {
    if (!interaction.inGuild() || !interaction.guildId) {
      const card = buildInfoCard({
        title: '⚠️ Sunucu Gerekli',
        description: 'Bu komut yalnızca sunucular içinde kullanılabilir.',
        color: UI_COLORS.rose,
      });
      await interaction.reply(v2Payload(card, true));
      return;
    }

    const client = interaction.client as VisoClient;
    const sub = interaction.options.getSubcommand();

    if (sub === 'panel') {
      const config = await client.gazette.getConfig(interaction.guildId);
      await interaction.reply(v2Payload(buildGazetteAdminPanelCard(config), true));
      return;
    }

    if (sub === 'kimlik') {
      const ad = interaction.options.getString('ad');
      const slogan = interaction.options.getString('slogan');
      const renkRaw = interaction.options.getString('renk');
      const uslup = interaction.options.getString('uslup') as GazetteTone | null;
      const kapakRaw = interaction.options.getString('kapak_url');
      const altBilgiRaw = interaction.options.getString('alt_bilgi');

      let parsedColor: string | undefined;
      if (renkRaw !== null) {
        const hex = parseHexColor(renkRaw);
        if (!hex) {
          await interaction.reply(
            v2Payload(
              buildInfoCard({
                title: '⚠️ Geçersiz Renk Kodu',
                description: 'Lütfen `#F59E0B` gibi 6 haneli bir HEX renk kodu gir.',
                color: UI_COLORS.rose,
              }),
              true,
            ),
          );
          return;
        }
        parsedColor = hex;
      }

      let bannerUrl: string | null | undefined;
      if (kapakRaw !== null) {
        const trimmed = kapakRaw.trim();
        if (trimmed.toLowerCase() === 'kaldir' || trimmed.toLowerCase() === 'kaldır') {
          bannerUrl = null;
        } else {
          try {
            const parsed = new URL(trimmed);
            if (parsed.protocol !== 'https:') {
              throw new Error('https required');
            }
            bannerUrl = parsed.toString();
          } catch {
            await interaction.reply(
              v2Payload(
                buildInfoCard({
                  title: '⚠️ Geçersiz Kapak URL',
                  description:
                    'Kapak görseli `https://` ile başlayan geçerli bir resim bağlantısı olmalıdır (kaldırmak için `kaldir` yaz).',
                  color: UI_COLORS.rose,
                }),
                true,
              ),
            );
            return;
          }
        }
      }

      let footerText: string | null | undefined;
      if (altBilgiRaw !== null) {
        const trimmed = altBilgiRaw.trim();
        footerText =
          trimmed.toLowerCase() === 'kaldir' || trimmed.toLowerCase() === 'kaldır' ? null : trimmed;
      }

      const updated = await client.gazette.updateConfig(interaction.guildId, {
        ...(ad !== null ? { paperName: ad.trim() } : {}),
        ...(slogan !== null ? { subtitle: slogan.trim() } : {}),
        ...(parsedColor !== undefined ? { accentColorHex: parsedColor } : {}),
        ...(uslup !== null ? { tone: uslup } : {}),
        ...(bannerUrl !== undefined ? { bannerUrl } : {}),
        ...(footerText !== undefined ? { footerText } : {}),
      });

      await interaction.reply(v2Payload(buildGazetteAdminPanelCard(updated), true));
      return;
    }

    if (sub === 'takvim') {
      const channel = interaction.options.getChannel('kanal');
      const weekday = interaction.options.getInteger('gun');
      const hour = interaction.options.getInteger('saat');
      const role = interaction.options.getRole('rol');
      const clearRole = interaction.options.getBoolean('rol_kaldir');
      const reward = interaction.options.getInteger('odul');
      const enabled = interaction.options.getBoolean('aktif');

      const updated = await client.gazette.updateConfig(interaction.guildId, {
        ...(channel ? { channelId: channel.id } : {}),
        ...(weekday !== null ? { publishWeekday: weekday } : {}),
        ...(hour !== null ? { publishHour: hour } : {}),
        ...(clearRole ? { mentionRoleId: null } : role ? { mentionRoleId: role.id } : {}),
        ...(reward !== null ? { rewardPoints: reward } : {}),
        ...(enabled !== null ? { enabled } : {}),
      });

      await interaction.reply(v2Payload(buildGazetteAdminPanelCard(updated), true));
      return;
    }

    if (sub === 'kose') {
      const category = interaction.options.getString('kategori', true) as GazetteCategoryKey;
      const enabledOpt = interaction.options.getBoolean('aktif');
      const title = interaction.options.getString('baslik');
      const emoji = interaction.options.getString('emoji');
      const template = interaction.options.getString('sablon');
      const reset = interaction.options.getBoolean('sifirla') ?? false;

      let config = await client.gazette.getConfig(interaction.guildId);

      if (enabledOpt !== null) {
        const currentlyEnabled = config.enabledCategories.includes(category);
        if (enabledOpt !== currentlyEnabled) {
          config = (await client.gazette.toggleCategory(interaction.guildId, category)).config;
        }
      }

      if (reset) {
        config = await client.gazette.setCategoryOverride(interaction.guildId, category, null);
      } else if (title !== null || emoji !== null || template !== null) {
        config = await client.gazette.setCategoryOverride(interaction.guildId, category, {
          ...(title !== null ? { title: title.trim() } : {}),
          ...(emoji !== null ? { emoji: emoji.trim() } : {}),
          ...(template !== null ? { template: template.trim() } : {}),
        });
      }

      await interaction.reply(v2Payload(buildGazetteAdminPanelCard(config), true));
      return;
    }

    if (sub === 'haber-ekle') {
      const title = interaction.options.getString('baslik', true);
      const body = interaction.options.getString('icerik', true);
      const res = await client.gazette.addCustomStory(interaction.guildId, {
        title,
        body,
        authorId: interaction.user.id,
      });

      if (!res.ok) {
        await interaction.reply(
          v2Payload(
            buildInfoCard({
              title: '⚠️ Özel Haber Eklenemedi',
              description: res.message,
              color: UI_COLORS.rose,
            }),
            true,
          ),
        );
        return;
      }

      await interaction.reply(v2Payload(buildGazetteAdminPanelCard(res.config), true));
      return;
    }

    if (sub === 'haber-temizle') {
      const updated = await client.gazette.clearCustomStories(interaction.guildId);
      await interaction.reply(v2Payload(buildGazetteAdminPanelCard(updated), true));
      return;
    }

    if (sub === 'yayinla') {
      const distributeRewards = interaction.options.getBoolean('odul_dagit') ?? false;
      const clearStoriesAfter = interaction.options.getBoolean('haberleri_temizle') ?? false;
      const channel = interaction.options.getChannel('kanal');

      const res = await client.gazette.publishEdition(client, interaction.guildId, {
        distributeRewards,
        clearStoriesAfter,
        ...(channel ? { forceChannelId: channel.id } : {}),
      });

      await interaction.reply(
        v2Payload(
          buildInfoCard({
            title: res.ok ? '🗞️ Baskı Yayınlandı!' : '❌ Baskı Yayınlanamadı',
            description: res.message,
            color: res.ok ? UI_COLORS.emerald : UI_COLORS.rose,
          }),
          true,
        ),
      );
      return;
    }

    if (sub === 'arsiv') {
      const requestedIssue = interaction.options.getInteger('sayi');
      const archives = await client.gazette.getArchiveList(interaction.guildId, 25);
      if (archives.length === 0) {
        await interaction.reply(
          v2Payload(
            buildInfoCard({
              title: '📚 Arşiv Henüz Boş',
              description: 'Henüz yayınlanıp arşivlenmiş bir VisoGazete sayısı bulunmuyor.',
              color: UI_COLORS.amber,
            }),
            true,
          ),
        );
        return;
      }

      const foundIdx =
        requestedIssue !== null ? archives.findIndex((a) => a.issueNumber === requestedIssue) : 0;
      if (foundIdx === -1) {
        await interaction.reply(
          v2Payload(
            buildInfoCard({
              title: '⚠️ Sayı Bulunamadı',
              description: `Arşivde **Sayı #${requestedIssue}** kaydı bulunamadı.`,
              color: UI_COLORS.rose,
            }),
            true,
          ),
        );
        return;
      }

      const selected = archives[foundIdx]!;
      const userIds = selected.awards.flatMap((a) =>
        a.secondaryUserId ? [a.primaryUserId, a.secondaryUserId] : [a.primaryUserId],
      );
      const displayNames = await resolveDisplayNames(client, interaction.guild, userIds);
      await interaction.reply(
        v2Payload(
          buildGazetteArchiveCard({
            archive: selected,
            index: foundIdx,
            total: archives.length,
            displayNames,
          }),
          true,
        ),
      );
    }
  },
};

export default gazeteAyarCommand;
