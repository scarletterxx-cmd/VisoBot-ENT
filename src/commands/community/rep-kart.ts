import { MessageFlags, SlashCommandBuilder } from 'discord.js';
import type { VisoClient } from '../../client/VisoClient.js';
import { ECONOMY_CONFIG } from '../../config/economy.js';
import { parseHexColor } from '../../services/shopService.js';
import type { SlashCommand } from '../../types/command.js';
import { buildInfoCard, buildRepCardPayload, UI_COLORS, v2Payload } from '../../utils/ui.js';

const ALLOWED_IMAGE_MIME = new Map<string, string>([
  ['image/png', 'image/png'],
  ['image/jpeg', 'image/jpeg'],
  ['image/jpg', 'image/jpeg'],
  ['image/gif', 'image/gif'],
  ['image/webp', 'image/webp'],
]);

function inferMimeFromUrl(url: string): string | null {
  const lower = url.split('?')[0]?.toLowerCase() ?? '';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.webp')) return 'image/webp';
  return null;
}

function isValidHttpsImageUrl(raw: string): boolean {
  if (raw.length > 500) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export const repKartCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('rep-kart')
    .setDescription('Rep aldığında görünecek kişisel fotoğrafını ve mesajını özelleştirir')
    .addSubcommand((sub) =>
      sub
        .setName('ayarla')
        .setDescription('Rep kartındaki özel fotoğrafını ve mesajını ayarlar')
        .addStringOption((opt) =>
          opt
            .setName('mesaj')
            .setDescription('Rep aldığında kartın altında görünecek özel mesajın')
            .setMaxLength(ECONOMY_CONFIG.rep.maxCardMessageLength)
            .setRequired(false),
        )
        .addAttachmentOption((opt) =>
          opt
            .setName('fotoğraf')
            .setDescription(
              'Rep kartının altında çıkacak özel fotoğraf (PNG/JPG/GIF/WEBP, max 1.5 MB)',
            )
            .setRequired(false),
        )
        .addStringOption((opt) =>
          opt
            .setName('görsel_url')
            .setDescription('Alternatif olarak doğrudan https:// görsel bağlantısı')
            .setMaxLength(500)
            .setRequired(false),
        )
        .addStringOption((opt) =>
          opt
            .setName('renk')
            .setDescription('Kart şerit rengi hex kodu (örn: #FF2E93)')
            .setMinLength(6)
            .setMaxLength(7)
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('görüntüle')
        .setDescription('Kendi veya bir üyenin Rep Kartını önizler')
        .addUserOption((opt) =>
          opt
            .setName('kullanıcı')
            .setDescription('Kartı görüntülenecek üye (varsayılan: sen)')
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('sıfırla')
        .setDescription('Özel Rep Kartı fotoğrafını veya mesajını sıfırlar')
        .addStringOption((opt) =>
          opt
            .setName('bölüm')
            .setDescription('Sıfırlanacak bölüm')
            .setRequired(false)
            .addChoices(
              { name: '🖼️ Sadece Fotoğraf', value: 'fotograf' },
              { name: '💬 Sadece Mesaj', value: 'mesaj' },
              { name: '🎨 Sadece Renk', value: 'renk' },
              { name: '🗑️ Fotoğraf + Mesaj + Renk (Hepsi)', value: 'hepsi' },
            ),
        ),
    ),
  cooldown: 5,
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
    const subcommand = interaction.options.getSubcommand();

    if (subcommand === 'görüntüle') {
      const target = interaction.options.getUser('kullanıcı') ?? interaction.user;
      if (target.bot) {
        const card = buildInfoCard({
          title: '🤖 Geçersiz Hedef',
          description: 'Botların Rep Kartı bulunmuyor.',
          color: UI_COLORS.rose,
        });
        await interaction.reply(v2Payload(card, true));
        return;
      }

      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const profile = await client.engagement.getProfile(interaction.guildId, target.id);
      const payload = buildRepCardPayload(
        {
          fromUserId: interaction.user.id,
          toUserId: target.id,
          toDisplayName: target.displayName,
          toAvatarUrl: target.displayAvatarURL({ size: 512 }),
          awardedPoints: 0,
          recipientRepCount: profile.repCount,
          recipientVisoPoints: profile.visoPoints,
          reason: null,
          repCardMessage: profile.repCardMessage,
          repCardImageUrl: profile.repCardImageUrl,
          repCardImageData: profile.repCardImageData,
          repCardColorHex: profile.repCardColorHex,
          isPreview: true,
          sourceLabel:
            target.id === interaction.user.id
              ? 'Önizleme • /rep-kart ayarla veya /profil → 🎨 Rep Kartım ile düzenleyebilirsin'
              : 'Önizleme • Birisi bu üyeye rep verdiğinde kart bu şekilde görünür',
        },
        true,
      );

      await interaction.editReply(payload);
      return;
    }

    if (subcommand === 'sıfırla') {
      const section = interaction.options.getString('bölüm') ?? 'hepsi';
      const patch =
        section === 'fotograf'
          ? { repCardImageUrl: null, repCardImageData: null }
          : section === 'mesaj'
            ? { repCardMessage: null }
            : section === 'renk'
              ? { repCardColorHex: null }
              : {
                  repCardMessage: null,
                  repCardImageUrl: null,
                  repCardImageData: null,
                  repCardColorHex: null,
                };

      await client.engagement.updateRepCard(interaction.guildId, interaction.user.id, patch);

      const label =
        section === 'fotograf'
          ? 'özel fotoğrafın'
          : section === 'mesaj'
            ? 'özel mesajın'
            : section === 'renk'
              ? 'özel kart rengin'
              : 'özel fotoğrafın, mesajın ve rengin';

      const card = buildInfoCard({
        title: '🗑️ Rep Kartı Sıfırlandı',
        description: `Rep kartındaki **${label}** temizlendi. Tekrar ayarlamak için \`/rep-kart ayarla\` kullanabilirsin.`,
        color: UI_COLORS.amber,
      });
      await interaction.reply(v2Payload(card, true));
      return;
    }

    // subcommand === 'ayarla'
    const messageInput = interaction.options.getString('mesaj');
    const attachment = interaction.options.getAttachment('fotoğraf');
    const imageUrlInput = interaction.options.getString('görsel_url')?.trim() ?? null;
    const colorInput = interaction.options.getString('renk')?.trim() ?? null;

    if (messageInput === null && !attachment && !imageUrlInput && !colorInput) {
      const card = buildInfoCard({
        title: 'ℹ️ Bilgi Gerekli',
        description: 'En az bir alan girmelisin: `mesaj`, `renk`, `fotoğraf` veya `görsel_url`.',
        color: UI_COLORS.amber,
      });
      await interaction.reply(v2Payload(card, true));
      return;
    }

    let parsedColorHex: string | undefined;
    if (colorInput !== null) {
      const parsed = parseHexColor(colorInput);
      if (!parsed) {
        const card = buildInfoCard({
          title: '⚠️ Geçersiz Renk Kodu',
          description: 'Kart rengi geçerli bir 6 haneli hex kodu olmalıdır (örn. `#FF2E93`).',
          color: UI_COLORS.rose,
        });
        await interaction.reply(v2Payload(card, true));
        return;
      }
      parsedColorHex = parsed;
    }

    if (attachment && imageUrlInput) {
      const card = buildInfoCard({
        title: '⚠️ Tek Görsel Seç',
        description:
          'Aynı anda hem `fotoğraf` dosyası hem `görsel_url` veremezsin; ikisinden birini seç.',
        color: UI_COLORS.rose,
      });
      await interaction.reply(v2Payload(card, true));
      return;
    }

    if (imageUrlInput !== null && !isValidHttpsImageUrl(imageUrlInput)) {
      const card = buildInfoCard({
        title: '⚠️ Geçersiz Görsel Bağlantısı',
        description: 'Lütfen geçerli bir `https://` ile başlayan görsel bağlantısı gir.',
        color: UI_COLORS.rose,
      });
      await interaction.reply(v2Payload(card, true));
      return;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const patch: {
      repCardMessage?: string | null;
      repCardImageUrl?: string | null;
      repCardImageData?: string | null;
      repCardColorHex?: string | null;
    } = {};

    if (messageInput !== null) {
      patch.repCardMessage = messageInput;
    }

    if (parsedColorHex !== undefined) {
      patch.repCardColorHex = parsedColorHex;
    }

    if (imageUrlInput !== null) {
      patch.repCardImageUrl = imageUrlInput;
      patch.repCardImageData = null;
    }

    if (attachment) {
      const baseMime = attachment.contentType?.split(';')[0]?.trim().toLowerCase() ?? '';
      const resolvedMime = ALLOWED_IMAGE_MIME.get(baseMime) ?? inferMimeFromUrl(attachment.url);

      if (!resolvedMime) {
        const card = buildInfoCard({
          title: '⚠️ Desteklenmeyen Dosya Türü',
          description: 'Yalnızca **PNG, JPG, GIF veya WEBP** formatında görsel yükleyebilirsin.',
          color: UI_COLORS.rose,
        });
        await interaction.editReply(v2Payload(card, true));
        return;
      }

      if (attachment.size > ECONOMY_CONFIG.rep.maxCardImageBytes) {
        const card = buildInfoCard({
          title: '⚠️ Dosya Çok Büyük',
          description:
            'Yüklenen fotoğraf en fazla **1.5 MB** olabilir. Daha küçük bir görsel seç veya `görsel_url` kullan.',
          color: UI_COLORS.rose,
        });
        await interaction.editReply(v2Payload(card, true));
        return;
      }

      try {
        const response = await fetch(attachment.url, { signal: AbortSignal.timeout(10_000) });
        if (!response.ok) {
          throw new Error(`Image fetch failed with status ${response.status}`);
        }
        const buffer = Buffer.from(await response.arrayBuffer());
        if (buffer.byteLength === 0 || buffer.byteLength > ECONOMY_CONFIG.rep.maxCardImageBytes) {
          throw new Error('Downloaded image exceeded size limit or was empty');
        }

        patch.repCardImageData = `data:${resolvedMime};base64,${buffer.toString('base64')}`;
        patch.repCardImageUrl = null;
      } catch {
        const card = buildInfoCard({
          title: '❌ Görsel Alınamadı',
          description:
            'Yüklenen fotoğraf indirilirken bir sorun oluştu. Tekrar dene veya `görsel_url` kullan.',
          color: UI_COLORS.rose,
        });
        await interaction.editReply(v2Payload(card, true));
        return;
      }
    }

    const updated = await client.engagement.updateRepCard(
      interaction.guildId,
      interaction.user.id,
      patch,
    );

    const previewPayload = buildRepCardPayload(
      {
        fromUserId: interaction.user.id,
        toUserId: interaction.user.id,
        toDisplayName: interaction.user.displayName,
        toAvatarUrl: interaction.user.displayAvatarURL({ size: 512 }),
        awardedPoints: 0,
        recipientRepCount: updated.repCount,
        recipientVisoPoints: updated.visoPoints,
        reason: null,
        repCardMessage: updated.repCardMessage,
        repCardImageUrl: updated.repCardImageUrl,
        repCardImageData: updated.repCardImageData,
        repCardColorHex: updated.repCardColorHex,
        isPreview: true,
        sourceLabel: '✅ Rep Kartın güncellendi! Birisi sana rep verdiğinde böyle görünecek.',
      },
      true,
    );

    await interaction.editReply(previewPayload);
  },
};

export default repKartCommand;
