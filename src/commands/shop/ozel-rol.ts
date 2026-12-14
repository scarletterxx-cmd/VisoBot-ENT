import { MessageFlags, SlashCommandBuilder } from 'discord.js';
import type { VisoClient } from '../../client/VisoClient.js';
import { ECONOMY_CONFIG } from '../../config/economy.js';
import { CUSTOM_ROLE_ITEM_KEY } from '../../config/shopCatalog.js';
import {
  downloadRoleIconBuffer,
  getEffectiveShopPrice,
  parseHexColor,
} from '../../services/shopService.js';
import type { SlashCommand } from '../../types/command.js';
import { dispatchAuditLog } from '../../utils/auditLog.js';
import { buildCustomRoleDeleteConfirmCard, buildCustomRoleStatusCard } from '../../utils/shopUi.js';
import { buildInfoCard, UI_COLORS, v2Payload } from '../../utils/ui.js';

export const ozelRolCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('özel-rol')
    .setDescription('Visored Star üyelerine özel kişisel rolünü oluştur, gradyan/ikon düzenle')
    .addSubcommand((sub) =>
      sub
        .setName('oluştur')
        .setDescription('Mağazadan kişisel özel rol oluşturur (sadece Visored Star)')
        .addStringOption((opt) =>
          opt
            .setName('isim')
            .setDescription('Rol adı (1-50 karakter)')
            .setMinLength(1)
            .setMaxLength(50)
            .setRequired(true),
        )
        .addStringOption((opt) =>
          opt
            .setName('renk1')
            .setDescription('Ana renk hex kodu (örn: #FF2E93)')
            .setMinLength(6)
            .setMaxLength(7)
            .setRequired(true),
        )
        .addStringOption((opt) =>
          opt
            .setName('renk2')
            .setDescription('Gradyan için 2. renk hex kodu (opsiyonel, örn: #6C5CE7)')
            .setMinLength(6)
            .setMaxLength(7)
            .setRequired(false),
        )
        .addAttachmentOption((opt) =>
          opt
            .setName('ikon_dosya')
            .setDescription('Rol ikonu dosyası (PNG/JPG, en fazla 256 KB)')
            .setRequired(false),
        )
        .addStringOption((opt) =>
          opt
            .setName('ikon_emoji')
            .setDescription('Rol ikonu olarak tek bir Unicode emoji (örn: 🔥)')
            .setMaxLength(16)
            .setRequired(false),
        )
        .addStringOption((opt) =>
          opt
            .setName('ikon_url')
            .setDescription('Rol ikonu için https:// PNG/JPG bağlantısı')
            .setMaxLength(300)
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('düzenle')
        .setDescription(
          'Mevcut kişisel özel rolünün adını, rengini, gradyanını veya ikonunu ücretsiz değiştirir',
        )
        .addStringOption((opt) =>
          opt
            .setName('isim')
            .setDescription('Yeni rol adı')
            .setMinLength(1)
            .setMaxLength(50)
            .setRequired(false),
        )
        .addStringOption((opt) =>
          opt
            .setName('renk1')
            .setDescription('Yeni ana renk hex kodu (örn: #00D2FF)')
            .setMinLength(6)
            .setMaxLength(7)
            .setRequired(false),
        )
        .addStringOption((opt) =>
          opt
            .setName('renk2')
            .setDescription('Gradyan için 2. renk hex kodu (örn: #3A7BD5)')
            .setMinLength(6)
            .setMaxLength(7)
            .setRequired(false),
        )
        .addBooleanOption((opt) =>
          opt
            .setName('gradyan_kaldır')
            .setDescription('Gradyanı kapatıp düz renge dön')
            .setRequired(false),
        )
        .addAttachmentOption((opt) =>
          opt
            .setName('ikon_dosya')
            .setDescription('Yeni rol ikonu dosyası (PNG/JPG, max 256 KB)')
            .setRequired(false),
        )
        .addStringOption((opt) =>
          opt
            .setName('ikon_emoji')
            .setDescription('Yeni rol ikonu emojisi (örn: ⚡)')
            .setMaxLength(16)
            .setRequired(false),
        )
        .addStringOption((opt) =>
          opt
            .setName('ikon_url')
            .setDescription('Yeni rol ikonu https:// PNG/JPG bağlantısı')
            .setMaxLength(300)
            .setRequired(false),
        )
        .addBooleanOption((opt) =>
          opt.setName('ikon_kaldır').setDescription('Rol ikonunu kaldır').setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub.setName('durum').setDescription('Mevcut kişisel özel rolünün detaylarını gösterir'),
    )
    .addSubcommand((sub) =>
      sub.setName('sil').setDescription('Mevcut kişisel özel rolünü sunucudan kaldırır'),
    ),
  cooldown: 5,
  async execute(interaction) {
    if (!interaction.inGuild() || !interaction.guild || !interaction.guildId) {
      await interaction.reply(
        v2Payload(
          buildInfoCard({
            title: '⚠️ Sunucu Gerekli',
            description: 'Bu komut sadece sunucular içinde kullanılabilir.',
            color: UI_COLORS.rose,
          }),
          true,
        ),
      );
      return;
    }

    const client = interaction.client as VisoClient;
    const sub = interaction.options.getSubcommand();

    if (sub === 'durum') {
      const [purchase, item, settings] = await Promise.all([
        client.shop.getActivePurchaseByItem(
          interaction.guildId,
          interaction.user.id,
          CUSTOM_ROLE_ITEM_KEY,
        ),
        client.shop.getItem(interaction.guildId, CUSTOM_ROLE_ITEM_KEY),
        client.engagement.getGuildSettings(interaction.guildId),
      ]);
      if (!purchase || !purchase.roleId) {
        await interaction.reply(
          v2Payload(
            buildInfoCard({
              title: '👑 Kişisel Özel Rolün Yok',
              description:
                'Aktif bir kişisel özel rolün bulunmuyor. **🌟 Visored Star** isen `#mağaza` üzerinden veya `/özel-rol oluştur` ile açabilirsin.',
              color: UI_COLORS.amber,
            }),
            true,
          ),
        );
        return;
      }

      const role = await interaction.guild.roles.fetch(purchase.roleId).catch(() => null);
      const primaryHex = role
        ? `#${role.colors.primaryColor.toString(16).padStart(6, '0').toUpperCase()}`
        : 'Bilinmiyor';
      const secondaryHex =
        role && role.colors.secondaryColor !== null
          ? `#${role.colors.secondaryColor.toString(16).padStart(6, '0').toUpperCase()}`
          : null;
      const iconLabel = role?.unicodeEmoji ?? (role?.icon ? 'Özel Görsel ✅' : 'Yok');

      const extendPrice = item ? getEffectiveShopPrice(item, settings).finalPrice : null;

      await interaction.reply(
        v2Payload(
          buildCustomRoleStatusCard({
            roleId: purchase.roleId,
            primaryHex,
            secondaryHex,
            iconLabel,
            expiresAt: purchase.expiresAt,
            extendPrice,
          }),
          true,
        ),
      );
      return;
    }

    if (sub === 'sil') {
      const purchase = await client.shop.getActivePurchaseByItem(
        interaction.guildId,
        interaction.user.id,
        CUSTOM_ROLE_ITEM_KEY,
      );
      if (!purchase || !purchase.roleId) {
        await interaction.reply(
          v2Payload(
            buildInfoCard({
              title: 'ℹ️ Kişisel Özel Rolün Yok',
              description: 'Silinecek aktif bir kişisel özel rolün bulunmuyor.',
              color: UI_COLORS.amber,
            }),
            true,
          ),
        );
        return;
      }

      await interaction.reply(v2Payload(buildCustomRoleDeleteConfirmCard(purchase.roleId), true));
      return;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const name = interaction.options.getString('isim') ?? undefined;
    const rawColor1 = interaction.options.getString('renk1');
    const rawColor2 = interaction.options.getString('renk2');
    const iconFile = interaction.options.getAttachment('ikon_dosya');
    const iconEmoji = interaction.options.getString('ikon_emoji')?.trim() ?? null;
    const iconUrl = interaction.options.getString('ikon_url')?.trim() ?? null;

    let primaryColor: `#${string}` | undefined;
    if (rawColor1 !== null) {
      const parsed = parseHexColor(rawColor1);
      if (!parsed) {
        await interaction.editReply(
          v2Payload(
            buildInfoCard({
              title: '⚠️ Geçersiz Ana Renk',
              description: 'Geçerli bir 6 haneli hex kodu gir (örn. `#FF2E93`).',
              color: UI_COLORS.rose,
            }),
          ),
        );
        return;
      }
      primaryColor = parsed;
    }

    let secondaryColor: `#${string}` | undefined;
    if (rawColor2 !== null) {
      const parsed = parseHexColor(rawColor2);
      if (!parsed) {
        await interaction.editReply(
          v2Payload(
            buildInfoCard({
              title: '⚠️ Geçersiz Gradyan Rengi',
              description: '2. renk geçerli bir 6 haneli hex kodu olmalıdır (örn. `#6C5CE7`).',
              color: UI_COLORS.rose,
            }),
          ),
        );
        return;
      }
      secondaryColor = parsed;
    }

    const iconSourceCount = [iconFile, iconEmoji, iconUrl].filter(Boolean).length;
    if (iconSourceCount > 1) {
      await interaction.editReply(
        v2Payload(
          buildInfoCard({
            title: '⚠️ Tek İkon Kaynağı Seç',
            description:
              '`ikon_dosya`, `ikon_emoji` veya `ikon_url` seçeneklerinden yalnızca birini kullan.',
            color: UI_COLORS.rose,
          }),
        ),
      );
      return;
    }

    let iconBuffer: Buffer | null = null;
    if (iconFile) {
      if (iconFile.size > ECONOMY_CONFIG.shop.maxRoleIconBytes) {
        await interaction.editReply(
          v2Payload(
            buildInfoCard({
              title: '⚠️ İkon Çok Büyük',
              description: 'Discord rol ikonları en fazla **256 KB** olabilir.',
              color: UI_COLORS.rose,
            }),
          ),
        );
        return;
      }
      const downloaded = await downloadRoleIconBuffer(iconFile.url);
      if (!downloaded.ok) {
        await interaction.editReply(
          v2Payload(
            buildInfoCard({
              title: '⚠️ İkon Hatası',
              description: downloaded.message,
              color: UI_COLORS.rose,
            }),
          ),
        );
        return;
      }
      iconBuffer = downloaded.buffer;
    } else if (iconUrl) {
      const downloaded = await downloadRoleIconBuffer(iconUrl);
      if (!downloaded.ok) {
        await interaction.editReply(
          v2Payload(
            buildInfoCard({
              title: '⚠️ İkon Hatası',
              description: downloaded.message,
              color: UI_COLORS.rose,
            }),
          ),
        );
        return;
      }
      iconBuffer = downloaded.buffer;
    }

    if (sub === 'oluştur') {
      const res = await client.shop.createOrExtendCustomRole({
        guild: interaction.guild,
        userId: interaction.user.id,
        ...(name !== undefined ? { name } : {}),
        ...(primaryColor !== undefined ? { primaryColor } : {}),
        secondaryColor: secondaryColor ?? null,
        iconBuffer,
        unicodeEmoji: iconEmoji,
      });

      if (!res.ok) {
        await interaction.editReply(
          v2Payload(
            buildInfoCard({
              title: '❌ Özel Rol Oluşturulamadı',
              description: res.message,
              color: UI_COLORS.rose,
            }),
          ),
        );
        return;
      }

      const expiryText =
        res.purchase.expiresAt === null
          ? '**Kalıcı**'
          : `<t:${Math.floor(res.purchase.expiresAt / 1000)}:R>`;
      const lines = [
        res.extended
          ? `⏳ <@&${res.roleId}> rolünün süresi ${expiryText} tarihine kadar uzatıldı!`
          : `👑 <@&${res.roleId}> rolün başarıyla oluşturuldu ve sana verildi!`,
        `> ⏳ **Bitiş:** ${expiryText}  •  💎 **Kalan Bakiye:** \`${res.newBalance} ${ECONOMY_CONFIG.currencyName}\``,
      ];
      if (res.warnings.length > 0) {
        lines.push('', ...res.warnings.map((w) => `> ⚠️ ${w}`));
      }

      await interaction.editReply(
        v2Payload(
          buildInfoCard({
            title: res.extended ? '⏳ Süre Uzatıldı!' : '👑 Kişisel Özel Rolün Hazır!',
            description: lines.join('\n'),
            color: UI_COLORS.emerald,
          }),
        ),
      );
      void dispatchAuditLog(client, interaction.guildId, {
        title: res.extended ? '⏳ Kişisel Özel Rol Uzatıldı' : '👑 Kişisel Özel Rol Oluşturuldu',
        description: `<@${interaction.user.id}> üyesi <@&${res.roleId}> rolü için \`${res.paidPrice} ${ECONOMY_CONFIG.currencyName}\` harcadı.`,
        color: UI_COLORS.purple,
      });
      return;
    }

    // sub === 'düzenle'
    const clearGradient = interaction.options.getBoolean('gradyan_kaldır') ?? false;
    const clearIcon = interaction.options.getBoolean('ikon_kaldır') ?? false;

    if (
      name === undefined &&
      primaryColor === undefined &&
      secondaryColor === undefined &&
      !clearGradient &&
      !iconBuffer &&
      !iconEmoji &&
      !clearIcon
    ) {
      await interaction.editReply(
        v2Payload(
          buildInfoCard({
            title: 'ℹ️ Değişiklik Seçilmedi',
            description:
              'Güncellemek için en az bir seçenek (`isim`, `renk1`, `renk2`, `ikon_dosya` vb.) gir.',
            color: UI_COLORS.amber,
          }),
        ),
      );
      return;
    }

    const res = await client.shop.editCustomRole({
      guild: interaction.guild,
      userId: interaction.user.id,
      ...(name !== undefined ? { name } : {}),
      ...(primaryColor !== undefined ? { primaryColor } : {}),
      ...(secondaryColor !== undefined ? { secondaryColor } : {}),
      clearGradient,
      ...(iconBuffer ? { iconBuffer } : {}),
      ...(iconEmoji ? { unicodeEmoji: iconEmoji } : {}),
      clearIcon,
    });

    if (!res.ok) {
      await interaction.editReply(
        v2Payload(
          buildInfoCard({
            title: '❌ Düzenlenemedi',
            description: res.message,
            color: UI_COLORS.rose,
          }),
        ),
      );
      return;
    }

    const lines = [`👑 <@&${res.roleId}> rolün güncellendi!`];
    if (res.warnings.length > 0) {
      lines.push('', ...res.warnings.map((w) => `> ⚠️ ${w}`));
    }

    await interaction.editReply(
      v2Payload(
        buildInfoCard({
          title: '✅ Özel Rol Güncellendi',
          description: lines.join('\n'),
          color: UI_COLORS.emerald,
        }),
      ),
    );
  },
};

export default ozelRolCommand;
