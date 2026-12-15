import { escapeMarkdown, SlashCommandBuilder } from 'discord.js';
import type { VisoClient } from '../../client/VisoClient.js';
import type { SlashCommand } from '../../types/command.js';
import { buildInfoCard, UI_COLORS, v2Payload } from '../../utils/ui.js';
import { resolveDisplayNames } from '../../utils/userNames.js';
import {
  buildWordleLobbyCard,
  buildWordlePlayCard,
  buildWordleStatsCard,
} from '../../utils/wordleUi.js';

export const wordleCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('wordle')
    .setDescription('Günlük Türkçe Wordle (5 harfli ortak kelime) oyna ve sıralamayı gör')
    .addSubcommand((sub) =>
      sub.setName('oyna').setDescription('Bugünün 5 harfli Türkçe Wordle bulmacasını açar'),
    )
    .addSubcommand((sub) =>
      sub
        .setName('sıralama')
        .setDescription('Bugünün Wordle tablosunu ve en az hamlede bilenleri gösterir'),
    )
    .addSubcommand((sub) =>
      sub
        .setName('istatistik')
        .setDescription('Kişisel Wordle istatistiklerini ve serini gösterir'),
    ),
  cooldown: 3,
  async execute(interaction) {
    if (!interaction.inGuild() || !interaction.guildId) {
      await interaction.reply(
        v2Payload(
          buildInfoCard({
            title: '⚠️ Sunucu Gerekli',
            description: 'Bu komut yalnızca sunucular içinde kullanılabilir.',
            color: UI_COLORS.rose,
          }),
          true,
        ),
      );
      return;
    }

    const client = interaction.client as VisoClient;
    const sub = interaction.options.getSubcommand();
    const todayKey = client.wordle.getTodayDayKey();

    if (sub === 'oyna') {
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
      return;
    }

    if (sub === 'istatistik') {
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
      return;
    }

    // sub === 'sıralama'
    const [config, board] = await Promise.all([
      client.wordle.getConfig(interaction.guildId),
      client.wordle.getDayLeaderboard(interaction.guildId, todayKey),
    ]);
    const displayNames = await resolveDisplayNames(
      client,
      interaction.guild,
      board.winners.slice(0, 10).map((w) => w.userId),
    );
    const card = buildWordleLobbyCard({
      config,
      dayKey: todayKey,
      puzzleNumber: board.puzzleNumber,
      totalPlayers: board.totalPlayers,
      winners: board.winners,
      displayNames,
    });
    await interaction.reply(v2Payload(card));
  },
};

export default wordleCommand;
