import {
  ActionRowBuilder,
  escapeMarkdown,
  ModalBuilder,
  PermissionFlagsBits,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type ModalSubmitInteraction,
} from 'discord.js';
import type { VisoClient } from '../client/VisoClient.js';
import { buildInfoCard, UI_COLORS, v2Payload } from '../utils/ui.js';
import { resolveDisplayNames } from '../utils/userNames.js';
import {
  buildWordleConfigCard,
  buildWordleLobbyCard,
  buildWordlePlayCard,
  buildWordleShareCard,
  buildWordleStatsCard,
} from '../utils/wordleUi.js';

export async function handleWordleButton(interaction: ButtonInteraction): Promise<boolean> {
  const [namespace, action, arg] = interaction.customId.split(':');
  if (namespace !== 'wordle' && namespace !== 'wordleayar') return false;
  if (!interaction.inGuild() || !interaction.guildId) return true;

  const client = interaction.client as VisoClient;

  if (namespace === 'wordleayar') {
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
      await interaction.reply(
        v2Payload(
          buildInfoCard({
            title: '🔒 Yetki Yetersiz',
            description:
              'Wordle ayarlarını değiştirmek için **Sunucuyu Yönet** yetkisine sahip olmalısın.',
            color: UI_COLORS.rose,
          }),
          true,
        ),
      );
      return true;
    }

    if (action === 'post_now') {
      const res = await client.wordle.postDailyLobby(client, interaction.guildId);
      await interaction.reply(
        v2Payload(
          buildInfoCard({
            title: res.ok ? '🟩 Wordle Kartı Gönderildi!' : '❌ Gönderilemedi',
            description: res.message,
            color: res.ok ? UI_COLORS.emerald : UI_COLORS.rose,
          }),
          true,
        ),
      );
      return true;
    }

    const current = await client.wordle.getConfig(interaction.guildId);
    const updated = await client.wordle.updateConfig(interaction.guildId, {
      enabled: !current.enabled,
    });
    await interaction.update({ components: [buildWordleConfigCard(updated)] });
    return true;
  }

  // Player actions (wordle:*)
  const todayKey = client.wordle.getTodayDayKey();
  const dayKey = arg || todayKey;

  if (action === 'stats') {
    const stats = await client.wordle.getUserStats(interaction.guildId, interaction.user.id);
    await interaction.reply(
      v2Payload(
        buildWordleStatsCard({
          displayName: escapeMarkdown(interaction.user.displayName),
          stats,
        }),
        true,
      ),
    );
    return true;
  }

  if (action === 'refresh' || action === 'board_ephemeral') {
    const [config, board] = await Promise.all([
      client.wordle.getConfig(interaction.guildId),
      client.wordle.getDayLeaderboard(interaction.guildId, dayKey),
    ]);
    const displayNames = await resolveDisplayNames(
      client,
      interaction.guild,
      board.winners.slice(0, 10).map((w) => w.userId),
    );
    const card = buildWordleLobbyCard({
      config,
      dayKey,
      puzzleNumber: board.puzzleNumber,
      totalPlayers: board.totalPlayers,
      winners: board.winners,
      displayNames,
    });

    if (action === 'board_ephemeral') {
      await interaction.reply(v2Payload(card, true));
    } else {
      await interaction.update({
        components: [card],
        allowedMentions: { parse: [], users: [], roles: [] },
      });
    }
    return true;
  }

  if (action === 'play') {
    const play = await client.wordle.getOrCreatePlay(
      interaction.guildId,
      interaction.user.id,
      todayKey,
    );
    const card = buildWordlePlayCard({
      play,
      puzzleNumber: client.wordle.getPuzzleNumber(todayKey),
      evaluations: client.wordle.evaluatePlay(play),
      secret: client.wordle.getSecretWord(interaction.guildId, todayKey),
    });
    await interaction.reply(v2Payload(card, true));
    return true;
  }

  if (action === 'guess_modal') {
    if (dayKey !== todayKey) {
      await interaction.reply(
        v2Payload(
          buildInfoCard({
            title: '⏰ Yeni Gün Başladı',
            description:
              'Yeni günün Wordle kelimesi açıldı! `/wordle oyna` ile bugünkü oyuna başla.',
            color: UI_COLORS.amber,
          }),
          true,
        ),
      );
      return true;
    }

    const modal = new ModalBuilder()
      .setCustomId(`wordle-modal:guess:${todayKey}`)
      .setTitle('🟩 5 Harfli Türkçe Kelime Tahmini')
      .addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder()
            .setCustomId('guess_word')
            .setLabel('5 Harfli Türkçe Kelime (Örn: KALEM, ÇİÇEK)')
            .setPlaceholder('KALEM')
            .setStyle(TextInputStyle.Short)
            .setMinLength(5)
            .setMaxLength(5)
            .setRequired(true),
        ),
      );
    await interaction.showModal(modal);
    return true;
  }

  if (action === 'share') {
    const res = await client.wordle.markShared(interaction.guildId, interaction.user.id, dayKey);
    if (!res.ok || !res.play) {
      await interaction.reply(
        v2Payload(
          buildInfoCard({
            title: 'ℹ️ Paylaşılamadı',
            description: res.message ?? 'Sonuç paylaşılamadı.',
            color: UI_COLORS.amber,
          }),
          true,
        ),
      );
      return true;
    }

    const evaluations = client.wordle.evaluatePlay(res.play);
    const puzzleNumber = client.wordle.getPuzzleNumber(dayKey);
    const secret = client.wordle.getSecretWord(interaction.guildId, dayKey);

    // Update the ephemeral play card so the Share button shows as shared
    const updatedBoard = buildWordlePlayCard({
      play: res.play,
      puzzleNumber,
      evaluations,
      secret,
    });
    await interaction.update({ components: [updatedBoard] });

    // Post spoiler-free public share card in the current channel
    const shareCard = buildWordleShareCard({
      displayName: escapeMarkdown(interaction.user.displayName),
      play: res.play,
      puzzleNumber,
      evaluations,
    });
    if (interaction.channel && 'send' in interaction.channel) {
      await interaction.channel.send(v2Payload(shareCard)).catch(() => {});
    }
    return true;
  }

  return true;
}

export async function handleWordleModal(interaction: ModalSubmitInteraction): Promise<boolean> {
  const [namespace, action, dayKey] = interaction.customId.split(':');
  if (namespace !== 'wordle-modal' || action !== 'guess') return false;
  if (!interaction.inGuild() || !interaction.guildId) return true;

  const client = interaction.client as VisoClient;
  const rawGuess = interaction.fields.getTextInputValue('guess_word');
  const effectiveDayKey = dayKey || client.wordle.getTodayDayKey();

  const res = await client.wordle.submitGuess({
    guildId: interaction.guildId,
    userId: interaction.user.id,
    rawGuess,
    dayKey: effectiveDayKey,
  });

  if (!res.ok) {
    const currentPlay = await client.wordle.getOrCreatePlay(
      interaction.guildId,
      interaction.user.id,
      client.wordle.getTodayDayKey(),
    );
    const card = buildWordlePlayCard({
      play: currentPlay,
      puzzleNumber: client.wordle.getPuzzleNumber(currentPlay.dayKey),
      evaluations: client.wordle.evaluatePlay(currentPlay),
      secret: client.wordle.getSecretWord(interaction.guildId, currentPlay.dayKey),
      feedback: res.message,
    });
    if (interaction.isFromMessage()) {
      await interaction.update({ components: [card] });
    } else {
      await interaction.reply(v2Payload(card, true));
    }
    return true;
  }

  const card = buildWordlePlayCard({
    play: res.play,
    puzzleNumber: res.puzzleNumber,
    evaluations: res.evaluations,
    secret: res.secret,
  });

  if (interaction.isFromMessage()) {
    await interaction.update({ components: [card] });
  } else {
    await interaction.reply(v2Payload(card, true));
  }
  return true;
}
