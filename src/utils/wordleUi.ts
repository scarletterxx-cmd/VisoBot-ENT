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
import {
  formatWordleEmojiRow,
  toTurkishUpper,
  type WordleCellState,
} from '../config/wordleWords.js';
import type { WordleConfig, WordlePlay, WordleUserStats } from '../db/types.js';
import { UI_COLORS } from './ui.js';

function sep(divider = true): SeparatorBuilder {
  return new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(divider);
}

const MEDALS = ['🥇', '🥈', '🥉'];

function buildKeyboardSummary(guesses: string[], evaluations: WordleCellState[][]): string | null {
  if (guesses.length === 0) return null;
  const rank: Record<WordleCellState, number> = { gray: 1, yellow: 2, green: 3 };
  const letterStatus = new Map<string, WordleCellState>();

  for (let row = 0; row < guesses.length; row += 1) {
    const letters = [...toTurkishUpper(guesses[row]!)];
    const states = evaluations[row] ?? [];
    for (let col = 0; col < letters.length; col += 1) {
      const ch = letters[col]!;
      const st = states[col] ?? 'gray';
      const prev = letterStatus.get(ch);
      if (!prev || rank[st] > rank[prev]) {
        letterStatus.set(ch, st);
      }
    }
  }

  const greens = [...letterStatus.entries()]
    .filter(([, s]) => s === 'green')
    .map(([l]) => l)
    .sort((a, b) => a.localeCompare(b, 'tr-TR'));
  const yellows = [...letterStatus.entries()]
    .filter(([, s]) => s === 'yellow')
    .map(([l]) => l)
    .sort((a, b) => a.localeCompare(b, 'tr-TR'));
  const grays = [...letterStatus.entries()]
    .filter(([, s]) => s === 'gray')
    .map(([l]) => l)
    .sort((a, b) => a.localeCompare(b, 'tr-TR'));

  const parts: string[] = [];
  if (greens.length > 0) parts.push(`🟩 **Doğru:** \`${greens.join(' ')}\``);
  if (yellows.length > 0) parts.push(`🟨 **Var:** \`${yellows.join(' ')}\``);
  if (grays.length > 0) parts.push(`⬛ **Yok:** \`${grays.join(' ')}\``);
  return parts.join('\n');
}

export function buildWordleLobbyCard(params: {
  config: WordleConfig;
  dayKey: string;
  puzzleNumber: number;
  totalPlayers: number;
  winners: WordlePlay[];
  displayNames: Record<string, string>;
}): ContainerBuilder {
  const { config, dayKey, puzzleNumber, totalPlayers, winners, displayNames } = params;
  const formatName = (id: string) => `**${displayNames[id] ?? `Üye (${id.slice(-4)})`}**`;

  const container = new ContainerBuilder()
    .setAccentColor(UI_COLORS.emerald)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `## 🟩 Günlük Türkçe Wordle • #${puzzleNumber}`,
          `Tüm sunucu için bugünün 5 harfli Türkçe kelimesi hazır! Kendi özel ekranında **6 tahminde** bul, **+${config.baseRewardPoints}–${config.baseRewardPoints + 6} ${ECONOMY_CONFIG.currencyName}** kazan!`,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `> 📅 **Tarih:** \`${dayKey}\`  •  👥 **Oynayan:** \`${totalPlayers}\`  •  ✅ **Bilen:** \`${winners.length}\``,
          `> 💎 **Ödül:** Taban \`+${config.baseRewardPoints} VP\` *(1–2 hamlede +6, 3 hamlede +4, 4 hamlede +2 bonus!)*`,
        ].join('\n'),
      ),
    );

  if (winners.length > 0) {
    const topLines = winners.slice(0, 10).map((w, idx) => {
      const badge = MEDALS[idx] ?? `\`#${idx + 1}\``;
      return `${badge} ${formatName(w.userId)} — \`${w.attempts}/6\` *(+${w.rewardPoints} VP)*`;
    });
    container
      .addSeparatorComponents(sep(false))
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          [`**🏆 Bugünün En Az Hamlede Bilenleri**`, ...topLines].join('\n'),
        ),
      );
  } else {
    container
      .addSeparatorComponents(sep(false))
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          'Henüz bugünkü kelimeyi bilen çıkmadı — ilk çözen sen ol! 🟩',
        ),
      );
  }

  container
    .addSeparatorComponents(sep(false))
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`wordle:play:${dayKey}`)
          .setLabel('Oyna / Devam Et')
          .setEmoji('🟩')
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId(`wordle:refresh:${dayKey}`)
          .setLabel('Sıralamayı Yenile')
          .setEmoji('🔄')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId('wordle:stats')
          .setLabel('İstatistiklerim')
          .setEmoji('📊')
          .setStyle(ButtonStyle.Secondary),
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '-# Oyun ekranın yalnızca sana görünür (spoiler yok) • Her gece 00:00 (TR) yeni kelime açılır.',
      ),
    );

  return container;
}

export function buildWordlePlayCard(params: {
  play: WordlePlay;
  puzzleNumber: number;
  evaluations: WordleCellState[][];
  secret: string;
  feedback?: string;
}): ContainerBuilder {
  const { play, puzzleNumber, evaluations, secret, feedback } = params;

  const gridLines: string[] = [];
  for (let i = 0; i < 6; i += 1) {
    const guess = play.guesses[i];
    const evalRow = evaluations[i];
    if (guess && evalRow) {
      const emojis = formatWordleEmojiRow(evalRow);
      const spaced = [...toTurkishUpper(guess)].join(' ');
      gridLines.push(`${emojis}   \`${spaced}\``);
    } else {
      gridLines.push('⬜⬜⬜⬜⬜');
    }
  }

  const keyboard = buildKeyboardSummary(play.guesses, evaluations);
  const accent =
    play.status === 'won'
      ? UI_COLORS.emerald
      : play.status === 'lost'
        ? UI_COLORS.rose
        : UI_COLORS.brand;

  const statusLine =
    play.status === 'won'
      ? `🎉 **Tebrikler!** \`${play.attempts}/6\` hamlede doğru bildin! (**+${play.rewardPoints} ${ECONOMY_CONFIG.currencyName}**)`
      : play.status === 'lost'
        ? `😔 **Hakkın doldu!** Bugünün kelimesi: **\`${secret}\`**`
        : `**${play.attempts}/6** tahmin yapıldı — 5 harfli Türkçe bir kelime dene!`;

  const container = new ContainerBuilder()
    .setAccentColor(accent)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [`## 🟩 Türkçe Wordle #${puzzleNumber} • \`${play.dayKey}\``, statusLine].join('\n'),
      ),
    )
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(gridLines.join('\n')));

  if (keyboard) {
    container
      .addSeparatorComponents(sep(false))
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(keyboard));
  }

  if (feedback) {
    container
      .addSeparatorComponents(sep(false))
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(`> ⚠️ ${feedback}`));
  }

  container.addSeparatorComponents(sep(false));

  if (play.status === 'playing') {
    container.addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`wordle:guess_modal:${play.dayKey}`)
          .setLabel('Tahmin Yaz')
          .setEmoji('✍️')
          .setStyle(ButtonStyle.Primary),
      ),
    );
  } else {
    container.addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`wordle:share:${play.dayKey}`)
          .setLabel(play.shared ? 'Sohbete Paylaşıldı ✅' : "Sonucu Paylaş (Spoiler'sız)")
          .setEmoji('📤')
          .setStyle(ButtonStyle.Success)
          .setDisabled(play.shared),
        new ButtonBuilder()
          .setCustomId(`wordle:board_ephemeral:${play.dayKey}`)
          .setLabel('Bugünün Sıralaması')
          .setEmoji('🏆')
          .setStyle(ButtonStyle.Secondary),
      ),
    );
  }

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      '-# 🟩 Doğru yer · 🟨 Kelimede var (yanlış yer) · ⬛ Kelimede yok • Bu ekran yalnızca sana görünür.',
    ),
  );

  return container;
}

export function buildWordleShareCard(params: {
  displayName: string;
  play: WordlePlay;
  puzzleNumber: number;
  evaluations: WordleCellState[][];
}): ContainerBuilder {
  const { displayName, play, puzzleNumber, evaluations } = params;
  const scoreBadge = play.status === 'won' ? `${play.attempts}/6` : 'X/6';
  const grid = evaluations.map((row) => formatWordleEmojiRow(row)).join('\n');
  const rewardTag =
    play.status === 'won' && play.rewardPoints > 0
      ? `  •  💎 \`+${play.rewardPoints} ${ECONOMY_CONFIG.currencyName}\``
      : '';

  return new ContainerBuilder()
    .setAccentColor(play.status === 'won' ? UI_COLORS.emerald : UI_COLORS.amber)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `### 🟩 Türkçe Wordle #${puzzleNumber} • **${displayName}** — \`${scoreBadge}\`${rewardTag}`,
          grid,
        ].join('\n\n'),
      ),
    )
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`wordle:play:${play.dayKey}`)
          .setLabel('Sen de Oyna!')
          .setEmoji('🟩')
          .setStyle(ButtonStyle.Success),
      ),
    );
}

export function buildWordleStatsCard(params: {
  displayName: string;
  stats: WordleUserStats;
}): ContainerBuilder {
  const { displayName, stats } = params;
  const winRate = stats.played > 0 ? Math.round((stats.won / stats.played) * 100) : 0;

  return new ContainerBuilder()
    .setAccentColor(UI_COLORS.emerald)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`## 📊 ${displayName} • Wordle İstatistikleri`),
    )
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `> 🎮 **Oynanan:** \`${stats.played}\`  •  ✅ **Kazanılan:** \`${stats.won}\` (\`%${winRate}\`)`,
          `> 🎯 **En İyi Skor:** \`${stats.bestAttempts !== null ? `${stats.bestAttempts}/6` : '—'}\`  •  🔥 **Güncel Seri:** \`${stats.currentStreak} gün\``,
          `> 💎 **Wordle'dan Kazanılan:** \`${stats.totalPointsEarned} ${ECONOMY_CONFIG.currencyName}\``,
        ].join('\n'),
      ),
    );
}

export function buildWordleConfigCard(config: WordleConfig): ContainerBuilder {
  const channelText = config.channelId
    ? `<#${config.channelId}>`
    : '`Ayarlı değil (/wordle-ayar ayarla)`';
  const hourText = `${String(config.postHour).padStart(2, '0')}:00 (TR)`;

  return new ContainerBuilder()
    .setAccentColor(config.enabled ? UI_COLORS.emerald : UI_COLORS.amber)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          '## ⚙️ Günlük Türkçe Wordle Ayarları',
          'Her gün tüm sunucu için aynı 5 harfli Türkçe kelime bulmacası:',
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `> 📡 **Durum:** ${config.enabled ? '✅ Aktif' : '⏸️ Kapalı'}`,
          `> 📢 **Günlük Kart Kanalı:** ${channelText}`,
          `> ⏰ **Otomatik Gönderim:** \`Her gün ${hourText}\``,
          `> 💎 **Taban Ödül:** \`+${config.baseRewardPoints} ${ECONOMY_CONFIG.currencyName}\` *(+2/+4/+6 hızlı çözüm bonusu)*`,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep(false))
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId('wordleayar:toggle')
          .setLabel(config.enabled ? 'Wordle Kapat' : 'Wordle Aç')
          .setEmoji(config.enabled ? '⏸️' : '▶️')
          .setStyle(config.enabled ? ButtonStyle.Danger : ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId('wordleayar:post_now')
          .setLabel('Şimdi Gönder')
          .setEmoji('📤')
          .setStyle(ButtonStyle.Primary)
          .setDisabled(!config.channelId),
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '-# Komutlar: `/wordle-ayar ayarla` · `/wordle-ayar gönder` · `/wordle oyna`',
      ),
    );
}
