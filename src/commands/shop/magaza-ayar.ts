import { ChannelType, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import type { VisoClient } from '../../client/VisoClient.js';
import { ECONOMY_CONFIG } from '../../config/economy.js';
import type { ShopCategory } from '../../services/shopService.js';
import type { SlashCommand } from '../../types/command.js';
import { dispatchAuditLog } from '../../utils/auditLog.js';
import { syncPublicShopMessage } from '../../utils/shopShowcase.js';
import { buildShopConfigCard } from '../../utils/shopUi.js';
import { buildInfoCard, UI_COLORS, v2Payload } from '../../utils/ui.js';

export const magazaAyarCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('mağaza-ayar')
    .setDescription('VisoPuan mağazasının kanal, ürün ve fiyat ayarlarını yönetir')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub.setName('görüntüle').setDescription('Mevcut mağaza ürünlerini ve fiyatlarını listeler'),
    )
    .addSubcommand((sub) =>
      sub
        .setName('mağaza-kanalı')
        .setDescription(
          'Sabit mağaza vitrininin her zaman duracağı kanalı ayarlar ve mesajı gönderir',
        )
        .addChannelOption((opt) =>
          opt
            .setName('kanal')
            .setDescription('Mağaza kanalı (örn. #mağaza)')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
            .setRequired(true),
        )
        .addBooleanOption((opt) =>
          opt
            .setName('yeniden_gönder')
            .setDescription('Eski mesajı güncellemek yerine yeni mesaj at')
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('sohbet-kanalı')
        .setDescription('Resim ve harici sticker yetkilerinin verileceği ana sohbet kanalını seçer')
        .addChannelOption((opt) =>
          opt
            .setName('kanal')
            .setDescription('Ana sohbet kanalı')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('fiyat')
        .setDescription('Bir mağaza ürününün fiyatını, süresini veya durumunu günceller')
        .addStringOption((opt) =>
          opt
            .setName('ürün_anahtarı')
            .setDescription('Güncellenecek ürünü seç (yazmaya başlayınca otomatik tamamlanır)')
            .setAutocomplete(true)
            .setRequired(true),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('fiyat')
            .setDescription(`Yeni fiyat (${ECONOMY_CONFIG.currencyName})`)
            .setMinValue(1)
            .setMaxValue(100000)
            .setRequired(false),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('süre_gün')
            .setDescription('Süre (0 = Kalıcı, 1-365 gün)')
            .setMinValue(0)
            .setMaxValue(365)
            .setRequired(false),
        )
        .addBooleanOption((opt) =>
          opt.setName('aktif').setDescription('Mağazada satışta olsun mu?').setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('rol-ekle')
        .setDescription('Mağazaya yeni bir renk veya özel rol ekler')
        .addRoleOption((opt) =>
          opt.setName('rol').setDescription('Satılacak rol').setRequired(true),
        )
        .addStringOption((opt) =>
          opt
            .setName('kategori')
            .setDescription('Rol kategorisi')
            .addChoices(
              { name: '🎨 Renk Rolü', value: 'color' },
              { name: '🌟 Özel Rol', value: 'special_role' },
            )
            .setRequired(true),
        )
        .addStringOption((opt) =>
          opt
            .setName('isim')
            .setDescription('Mağazada görünecek isim')
            .setMaxLength(60)
            .setRequired(true),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('fiyat')
            .setDescription(`Fiyat (${ECONOMY_CONFIG.currencyName})`)
            .setMinValue(1)
            .setMaxValue(100000)
            .setRequired(true),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('süre_gün')
            .setDescription('Süre (0 = Kalıcı, varsayılan: 30)')
            .setMinValue(0)
            .setMaxValue(365)
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('indirim')
        .setDescription('Mağazada süreli indirim kampanyası başlatır veya kapatır')
        .addIntegerOption((opt) =>
          opt
            .setName('yüzde')
            .setDescription('İndirim yüzdesi (0 = Kampanyayı bitir, 5-80 = İndirim oranı)')
            .setMinValue(0)
            .setMaxValue(80)
            .setRequired(true),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('süre_saat')
            .setDescription('Kampanya süresi (saat, varsayılan: 24)')
            .setMinValue(1)
            .setMaxValue(168)
            .setRequired(false),
        )
        .addStringOption((opt) =>
          opt
            .setName('kategori')
            .setDescription('İndirimin geçerli olacağı kategori (varsayılan: Tüm Mağaza)')
            .addChoices(
              { name: '🛒 Tüm Mağaza', value: 'all' },
              { name: '🎨 Renk Rolleri', value: 'color' },
              { name: '🌟 Özel Roller (Visored Star)', value: 'special_role' },
              { name: '💬 Sohbet Yetkileri', value: 'chat_perm' },
              { name: '👑 Kişisel Özel Rol', value: 'custom_role' },
            )
            .setRequired(false),
        ),
    ),
  cooldown: 3,
  async autocomplete(interaction) {
    if (!interaction.guildId) {
      await interaction.respond([]);
      return;
    }
    const focused = interaction.options.getFocused(true);
    if (focused.name !== 'ürün_anahtarı') {
      await interaction.respond([]);
      return;
    }
    const client = interaction.client as VisoClient;
    const query = focused.value.trim().toLocaleLowerCase('tr-TR');
    const items = await client.shop.getItems(interaction.guildId, { includeDisabled: true });

    const matches = items
      .filter((item) => {
        if (!query) return true;
        return (
          item.itemKey.toLocaleLowerCase('tr-TR').includes(query) ||
          item.name.toLocaleLowerCase('tr-TR').includes(query)
        );
      })
      .slice(0, 25)
      .map((item) => {
        const status = item.enabled ? '' : ' [Kapalı]';
        const label = `${item.emoji} ${item.name} — ${item.price} VP (${item.itemKey})${status}`;
        return {
          name: label.slice(0, 100),
          value: item.itemKey,
        };
      });

    await interaction.respond(matches);
  },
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
      const [settings, items] = await Promise.all([
        client.engagement.getGuildSettings(interaction.guildId),
        client.shop.getItems(interaction.guildId, { includeDisabled: true }),
      ]);
      await interaction.reply(v2Payload(buildShopConfigCard(settings, items), true));
      return;
    }

    if (sub === 'mağaza-kanalı') {
      const channel = interaction.options.getChannel('kanal', true);
      const forceRepost = interaction.options.getBoolean('yeniden_gönder') ?? false;
      const current = await client.engagement.getGuildSettings(interaction.guildId);

      await client.engagement.updateGuildSettings(interaction.guildId, {
        shopChannelId: channel.id,
        ...(current.shopChannelId !== channel.id || forceRepost ? { shopMessageId: null } : {}),
      });

      const syncRes = await syncPublicShopMessage(client, interaction.guildId, { forceRepost });
      if (!syncRes.ok) {
        await interaction.reply(
          v2Payload(
            buildInfoCard({
              title: '❌ Mağaza Gönderilemedi',
              description: syncRes.error ?? 'Bilinmeyen hata.',
              color: UI_COLORS.rose,
            }),
            true,
          ),
        );
        return;
      }

      await interaction.reply(
        v2Payload(
          buildInfoCard({
            title: '✅ Sabit Mağaza Kanalı Ayarlandı',
            description: `<#${channel.id}> kanalında sabit mağaza mesajı aktif edildi!\n[Mesaja Git](${syncRes.messageUrl ?? ''})`,
            color: UI_COLORS.emerald,
          }),
          true,
        ),
      );
      return;
    }

    if (sub === 'sohbet-kanalı') {
      const channel = interaction.options.getChannel('kanal', true);
      const updated = await client.engagement.updateGuildSettings(interaction.guildId, {
        mainChatChannelId: channel.id,
      });
      await syncPublicShopMessage(client, interaction.guildId);
      const items = await client.shop.getItems(interaction.guildId, { includeDisabled: true });
      await interaction.reply(v2Payload(buildShopConfigCard(updated, items), true));
      return;
    }

    if (sub === 'fiyat') {
      const itemKey = interaction.options.getString('ürün_anahtarı', true).trim();
      const price = interaction.options.getInteger('fiyat');
      const durationInput = interaction.options.getInteger('süre_gün');
      const enabled = interaction.options.getBoolean('aktif');

      const updatedItem = await client.shop.updateItem(interaction.guildId, itemKey, {
        ...(price !== null ? { price } : {}),
        ...(durationInput !== null
          ? { durationDays: durationInput === 0 ? null : durationInput }
          : {}),
        ...(enabled !== null ? { enabled } : {}),
      });

      if (!updatedItem) {
        const errCard = buildInfoCard({
          title: '⚠️ Ürün Bulunamadı',
          description: `\`${itemKey}\` anahtarına sahip bir ürün yok. Listeyi görmek için \`/mağaza-ayar görüntüle\` kullan.`,
          color: UI_COLORS.rose,
        });
        await interaction.reply(v2Payload(errCard, true));
        return;
      }

      await syncPublicShopMessage(client, interaction.guildId);
      const [settings, items] = await Promise.all([
        client.engagement.getGuildSettings(interaction.guildId),
        client.shop.getItems(interaction.guildId, { includeDisabled: true }),
      ]);
      await interaction.reply(v2Payload(buildShopConfigCard(settings, items), true));
      return;
    }

    if (sub === 'rol-ekle') {
      const role = interaction.options.getRole('rol', true);
      const category = interaction.options.getString('kategori', true) as 'color' | 'special_role';
      const name = interaction.options.getString('isim', true).trim();
      const price = interaction.options.getInteger('fiyat', true);
      const durationInput = interaction.options.getInteger('süre_gün') ?? 30;
      const durationDays = durationInput === 0 ? null : durationInput;

      const itemKey = `${category === 'color' ? 'color' : 'role'}_${role.id}`;
      await client.shop.upsertItem({
        guildId: interaction.guildId,
        itemKey,
        category,
        name,
        description: `${role.name} rolü (${durationDays ? `${durationDays} gün` : 'kalıcı'}).`,
        emoji: category === 'color' ? '🎨' : '🌟',
        price,
        durationDays,
        roleId: role.id,
        permKey: null,
        enabled: true,
        sortOrder: category === 'color' ? 50 : 5,
      });

      await syncPublicShopMessage(client, interaction.guildId);
      const [settings, items] = await Promise.all([
        client.engagement.getGuildSettings(interaction.guildId),
        client.shop.getItems(interaction.guildId, { includeDisabled: true }),
      ]);
      await interaction.reply(v2Payload(buildShopConfigCard(settings, items), true));
      return;
    }

    if (sub === 'indirim') {
      const percent = interaction.options.getInteger('yüzde', true);
      const hours = interaction.options.getInteger('süre_saat') ?? 24;
      const category = (interaction.options.getString('kategori') ?? 'all') as 'all' | ShopCategory;

      if (percent === 0) {
        const updated = await client.engagement.updateGuildSettings(interaction.guildId, {
          shopDiscountPercent: 0,
          shopDiscountCategory: null,
          shopDiscountEndsAt: null,
        });
        await syncPublicShopMessage(client, interaction.guildId);
        void dispatchAuditLog(client, interaction.guildId, {
          title: '🏷️ Mağaza Kampanyası Sonlandırıldı',
          description: `<@${interaction.user.id}> aktif mağaza indirim kampanyasını kapattı.`,
          color: UI_COLORS.amber,
        });
        const items = await client.shop.getItems(interaction.guildId, { includeDisabled: true });
        await interaction.reply(v2Payload(buildShopConfigCard(updated, items), true));
        return;
      }

      const endsAt = Date.now() + hours * 60 * 60 * 1000;
      const updated = await client.engagement.updateGuildSettings(interaction.guildId, {
        shopDiscountPercent: percent,
        shopDiscountCategory: category,
        shopDiscountEndsAt: endsAt,
      });
      await syncPublicShopMessage(client, interaction.guildId);
      void dispatchAuditLog(client, interaction.guildId, {
        title: '🔥 Mağaza İndirim Kampanyası Başlatıldı',
        description: `<@${interaction.user.id}> tarafından **%${percent}** indirim başlatıldı (Kategori: \`${category}\`, Bitiş: <t:${Math.floor(endsAt / 1000)}:R>).`,
        color: UI_COLORS.gold,
      });
      const items = await client.shop.getItems(interaction.guildId, { includeDisabled: true });
      await interaction.reply(v2Payload(buildShopConfigCard(updated, items), true));
    }
  },
};

export default magazaAyarCommand;
