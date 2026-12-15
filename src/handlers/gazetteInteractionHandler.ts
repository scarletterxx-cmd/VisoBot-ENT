import {
  ActionRowBuilder,
  ModalBuilder,
  PermissionFlagsBits,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type ModalSubmitInteraction,
  type StringSelectMenuInteraction,
} from 'discord.js';
import type { VisoClient } from '../client/VisoClient.js';
import type { GazetteCategoryKey, GazetteTone } from '../db/types.js';
import { ALL_GAZETTE_CATEGORIES, collectGazetteUserIds } from '../services/gazetteService.js';
import {
  buildGazetteAdminPanelCard,
  buildGazetteArchiveCard,
  buildGazetteEditionCard,
  buildGazettePersonalReportCard,
} from '../utils/gazetteUi.js';
import { buildInfoCard, UI_COLORS, v2Payload } from '../utils/ui.js';
import { resolveDisplayNames, resolveUserAvatarUrl } from '../utils/userNames.js';

const TONE_CYCLE: readonly GazetteTone[] = ['magazin', 'resmi', 'kaos'];

export async function handleGazetteButton(interaction: ButtonInteraction): Promise<boolean> {
  const [namespace, action, arg, mode] = interaction.customId.split(':');
  if (namespace !== 'gazete' && namespace !== 'gazeteayar') return false;
  if (!interaction.inGuild() || !interaction.guildId) return true;

  const client = interaction.client as VisoClient;

  if (namespace === 'gazete') {
    const weekKey = arg || client.gazette.getCurrentWeekKey();

    if (action === 'mystats') {
      const [config, report] = await Promise.all([
        client.gazette.getConfig(interaction.guildId),
        client.gazette.getPersonalReport(interaction.guildId, interaction.user.id, weekKey),
      ]);
      const card = buildGazettePersonalReportCard({
        paperName: config.paperName,
        userId: interaction.user.id,
        report,
      });
      await interaction.reply(v2Payload(card, true));
      return true;
    }

    if (action === 'refresh') {
      const edition = await client.gazette.buildEdition(interaction.guildId, weekKey);
      const userIds = collectGazetteUserIds(edition);
      const [displayNames, mvpAvatarUrl] = await Promise.all([
        resolveDisplayNames(client, interaction.guild, userIds),
        edition.mvp
          ? resolveUserAvatarUrl(client, interaction.guild, edition.mvp.userId)
          : Promise.resolve(null),
      ]);
      const card = buildGazetteEditionCard({
        edition,
        isPreview: true,
        displayNames,
        ...(mvpAvatarUrl ? { mvpAvatarUrl } : {}),
        ...(interaction.guild?.iconURL({ size: 256 })
          ? { guildIconUrl: interaction.guild.iconURL({ size: 256 })! }
          : {}),
      });
      await interaction.update({
        components: [card],
        allowedMentions: { parse: [], users: [], roles: [] },
      });
      return true;
    }

    return true;
  }

  // Admin panel buttons (gazeteayar:*)
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    const card = buildInfoCard({
      title: '🔒 Yetki Yetersiz',
      description:
        'Gazete ayarlarını değiştirmek için **Sunucuyu Yönet** yetkisine sahip olmalısın.',
      color: UI_COLORS.rose,
    });
    await interaction.reply(v2Payload(card, true));
    return true;
  }

  if (action === 'preview') {
    const edition = await client.gazette.buildEdition(interaction.guildId);
    const userIds = collectGazetteUserIds(edition);
    const [displayNames, mvpAvatarUrl] = await Promise.all([
      resolveDisplayNames(client, interaction.guild, userIds),
      edition.mvp
        ? resolveUserAvatarUrl(client, interaction.guild, edition.mvp.userId)
        : Promise.resolve(null),
    ]);
    const card = buildGazetteEditionCard({
      edition,
      isPreview: true,
      displayNames,
      ...(mvpAvatarUrl ? { mvpAvatarUrl } : {}),
      ...(interaction.guild?.iconURL({ size: 256 })
        ? { guildIconUrl: interaction.guild.iconURL({ size: 256 })! }
        : {}),
    });
    await interaction.reply(v2Payload(card, true));
    return true;
  }

  if (action === 'add_story_modal') {
    const modal = new ModalBuilder()
      .setCustomId('gazete-modal:story')
      .setTitle('✍️ Gazeteye Özel Haber Ekle')
      .addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder()
            .setCustomId('story_title')
            .setLabel('Haber Başlığı')
            .setPlaceholder('Örn: Haftanın Sürpriz Turnuvası!')
            .setStyle(TextInputStyle.Short)
            .setMinLength(2)
            .setMaxLength(80)
            .setRequired(true),
        ),
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder()
            .setCustomId('story_body')
            .setLabel('Haber İçeriği')
            .setPlaceholder('Kısa, eğlenceli bir sunucu haberi veya duyuru yaz...')
            .setStyle(TextInputStyle.Paragraph)
            .setMinLength(4)
            .setMaxLength(280)
            .setRequired(true),
        ),
      );
    await interaction.showModal(modal);
    return true;
  }

  if (action === 'archive') {
    const archives = await client.gazette.getArchiveList(interaction.guildId, 25);
    if (archives.length === 0) {
      await interaction.reply(
        v2Payload(
          buildInfoCard({
            title: '📚 Arşiv Henüz Boş',
            description:
              'Henüz arşivlenmiş bir VisoGazete baskısı yok. İlk sayı basıldığında otomatik olarak burada saklanacak!',
            color: UI_COLORS.amber,
          }),
          true,
        ),
      );
      return true;
    }

    const parsedIdx = Number(arg ?? 0);
    const safeIdx = Number.isInteger(parsedIdx)
      ? Math.max(0, Math.min(archives.length - 1, parsedIdx))
      : 0;
    const selected = archives[safeIdx]!;
    const userIds = selected.awards.flatMap((a) =>
      a.secondaryUserId ? [a.primaryUserId, a.secondaryUserId] : [a.primaryUserId],
    );
    const displayNames = await resolveDisplayNames(client, interaction.guild, userIds);
    const card = buildGazetteArchiveCard({
      archive: selected,
      index: safeIdx,
      total: archives.length,
      displayNames,
    });

    if (mode === 'open') {
      await interaction.reply(v2Payload(card, true));
    } else {
      await interaction.update({
        components: [card],
        allowedMentions: { parse: [], users: [], roles: [] },
      });
    }
    return true;
  }

  if (action === 'publish_now') {
    const res = await client.gazette.publishEdition(client, interaction.guildId, {
      distributeRewards: false,
      clearStoriesAfter: false,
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
    return true;
  }

  const current = await client.gazette.getConfig(interaction.guildId);
  let updated = current;

  if (action === 'toggle_enabled') {
    updated = await client.gazette.updateConfig(interaction.guildId, { enabled: !current.enabled });
  } else if (action === 'cycle_tone') {
    const idx = TONE_CYCLE.indexOf(current.tone);
    const nextTone = TONE_CYCLE[(idx + 1) % TONE_CYCLE.length] ?? 'magazin';
    updated = await client.gazette.updateConfig(interaction.guildId, { tone: nextTone });
  } else if (action === 'toggle_stats') {
    updated = await client.gazette.updateConfig(interaction.guildId, {
      showServerStats: !current.showServerStats,
    });
  } else if (action === 'toggle_mentions') {
    updated = await client.gazette.updateConfig(interaction.guildId, {
      mentionWinners: !current.mentionWinners,
    });
  }

  await interaction.update({
    components: [buildGazetteAdminPanelCard(updated)],
  });
  return true;
}

export async function handleGazetteSelectMenu(
  interaction: StringSelectMenuInteraction,
): Promise<boolean> {
  const [namespace, action] = interaction.customId.split(':');
  if (namespace !== 'gazeteayar') return false;
  if (!interaction.inGuild() || !interaction.guildId) return true;

  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    const card = buildInfoCard({
      title: '🔒 Yetki Yetersiz',
      description:
        'Gazete köşelerini düzenlemek için **Sunucuyu Yönet** yetkisine sahip olmalısın.',
      color: UI_COLORS.rose,
    });
    await interaction.reply(v2Payload(card, true));
    return true;
  }

  if (action === 'toggle_cat') {
    const selected = interaction.values[0] as GazetteCategoryKey | undefined;
    if (!selected || !ALL_GAZETTE_CATEGORIES.includes(selected)) return true;

    const client = interaction.client as VisoClient;
    const { config } = await client.gazette.toggleCategory(interaction.guildId, selected);
    await interaction.update({
      components: [buildGazetteAdminPanelCard(config)],
    });
  }

  return true;
}

export async function handleGazetteModal(interaction: ModalSubmitInteraction): Promise<boolean> {
  if (interaction.customId !== 'gazete-modal:story') return false;
  if (!interaction.inGuild() || !interaction.guildId) return true;

  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    await interaction.reply(
      v2Payload(
        buildInfoCard({
          title: '🔒 Yetki Yetersiz',
          description:
            'Gazeteye özel haber eklemek için **Sunucuyu Yönet** yetkisine sahip olmalısın.',
          color: UI_COLORS.rose,
        }),
        true,
      ),
    );
    return true;
  }

  const client = interaction.client as VisoClient;
  const title = interaction.fields.getTextInputValue('story_title').trim();
  const body = interaction.fields.getTextInputValue('story_body').trim();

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
    return true;
  }

  await interaction.reply(
    v2Payload(
      buildInfoCard({
        title: '✅ Özel Haber Eklendi!',
        description: [
          `**${title}**`,
          `> ${body}`,
          '',
          `-# Toplam bekleyen özel haber: \`${res.config.customStories.length}\` • Sıradaki baskıda yer alacak.`,
        ].join('\n'),
        color: UI_COLORS.emerald,
      }),
      true,
    ),
  );
  return true;
}
