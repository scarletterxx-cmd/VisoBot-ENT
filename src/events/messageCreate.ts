import { escapeMarkdown, Events, type Message } from 'discord.js';
import type { VisoClient } from '../client/VisoClient.js';
import { ECONOMY_CONFIG } from '../config/economy.js';
import type { BotEvent } from '../types/command.js';
import { buildNumberGuessWinCard, buildQuickEventWinCard } from '../utils/eventUi.js';
import { logger } from '../utils/logger.js';
import { resetUnansweredEventStreak } from '../utils/numberGuessDispatcher.js';
import { dispatchRepLog } from '../utils/repLog.js';
import { parseRepReply } from '../utils/repParser.js';
import { formatDurationTr } from '../utils/time.js';
import {
  buildHappyHourEndCard,
  buildHappyHourStartCard,
  buildInfoCard,
  buildRepCardPayload,
  UI_COLORS,
  v2Payload,
} from '../utils/ui.js';

export const messageCreateEvent: BotEvent<Events.MessageCreate> = {
  name: Events.MessageCreate,
  async execute(message) {
    if (message.author.bot || !message.inGuild()) {
      return;
    }

    const client = message.client as VisoClient;
    const settings = await client.engagement.getGuildSettings(message.guildId);

    void client.weekly.recordMessage(message.guildId, message.author.id).catch((err: unknown) => {
      logger.debug({ err, guildId: message.guildId }, 'Failed recording weekly message');
    });

    void (async () => {
      let replyToUserId: string | null = null;
      if (message.reference?.messageId) {
        const replied =
          message.mentions.repliedUser ??
          (await message.fetchReference().catch(() => null))?.author ??
          null;
        if (replied && !replied.bot && replied.id !== message.author.id) {
          replyToUserId = replied.id;
        }
      }
      await client.gazette.recordMessage({
        guildId: message.guildId,
        userId: message.author.id,
        contentLength: message.content.trim().length,
        replyToUserId,
      });
      if (replyToUserId) {
        await client.blindBuddy.recordPartnerReply(
          message.guildId,
          message.author.id,
          replyToUserId,
          client,
        );
      }
    })().catch((err: unknown) => {
      logger.debug({ err, guildId: message.guildId }, 'Failed recording gazette message metrics');
    });

    // 1. Number Guess & Quick Event handling (when active in this channel)
    const guessOutcome = await client.numberGuess.handleGuess({
      guildId: message.guildId,
      channelId: message.channelId,
      userId: message.author.id,
      content: message.content,
    });

    if (guessOutcome.type === 'won') {
      resetUnansweredEventStreak(message.guildId, message.channelId);
      void client.weekly.recordEventWin(message.guildId, message.author.id).catch(() => {});
      const combo = await client.quickEvents.recordEventWinStreak(
        message.guildId,
        message.author.id,
      );
      await message.react('🎉').catch(() => {});
      const winCard = buildNumberGuessWinCard({
        winnerId: message.author.id,
        winnerName: escapeMarkdown(message.author.displayName),
        secret: guessOutcome.secret,
        attempts: guessOutcome.attempts,
        elapsedMs: guessOutcome.elapsedMs,
        rewardPoints: guessOutcome.rewardPoints,
        totalVisoPoints: combo.totalVisoPoints ?? guessOutcome.totalVisoPoints,
        comboStreak: combo.streak,
        comboBonus: combo.comboBonus,
      });
      await message.reply(v2Payload(winCard));
    } else if (guessOutcome.type === 'higher') {
      await message.react('⬆️').catch(() => {});
    } else if (guessOutcome.type === 'lower') {
      await message.react('⬇️').catch(() => {});
    } else if (guessOutcome.type === 'cooldown') {
      await message.react('⏳').catch(() => {});
    }

    const quickOutcome = await client.quickEvents.handleChatAnswer({
      guildId: message.guildId,
      channelId: message.channelId,
      userId: message.author.id,
      content: message.content,
    });

    if (quickOutcome.type === 'won') {
      resetUnansweredEventStreak(message.guildId, message.channelId);
      void client.weekly.recordEventWin(message.guildId, message.author.id).catch(() => {});
      const combo = await client.quickEvents.recordEventWinStreak(
        message.guildId,
        message.author.id,
      );
      await message.react('🎉').catch(() => {});
      const winCard = buildQuickEventWinCard({
        eventType: quickOutcome.eventType,
        winnerId: message.author.id,
        winnerName: escapeMarkdown(message.author.displayName),
        answerDisplay: quickOutcome.answerDisplay,
        attempts: quickOutcome.attempts,
        elapsedMs: quickOutcome.elapsedMs,
        rewardPoints: quickOutcome.rewardPoints,
        totalVisoPoints: combo.totalVisoPoints ?? quickOutcome.totalVisoPoints,
        comboStreak: combo.streak,
        comboBonus: combo.comboBonus,
      });
      await message.reply(v2Payload(winCard));
    }

    // 2. Happy Hour (Tatlı Saat) — only active in the configured main chat channel
    const isMainChatForHappyHour =
      settings.mainChatChannelId !== null && message.channelId === settings.mainChatChannelId;
    if (settings.happyHourEnabled && isMainChatForHappyHour) {
      let startMessagePromise: Promise<Message | null> | null = null;
      const outcome = await client.happyHour.handleMessage({
        guildId: message.guildId,
        channelId: message.channelId,
        userId: message.author.id,
        onEnd: (winnerIds) => {
          const endCard = buildHappyHourEndCard({
            winnerIds,
            rewardPoints: ECONOMY_CONFIG.happyHour.rewardPoints,
          });
          void (async () => {
            const [startMessage, endMessage] = await Promise.all([
              startMessagePromise ?? Promise.resolve(null),
              message.channel
                .send({
                  ...v2Payload(endCard),
                  allowedMentions: { parse: [] },
                })
                .catch((err: unknown) => {
                  logger.warn(
                    { err, channelId: message.channelId },
                    'Failed to send Happy Hour end card',
                  );
                  return null;
                }),
            ]);
            client.happyHour.scheduleMessageDeletion([startMessage, endMessage]);
          })();
        },
      });

      if (outcome.type === 'started') {
        const startCard = buildHappyHourStartCard({
          endsAtMs: outcome.endsAtMs,
          rewardPoints: outcome.rewardPoints,
          triggerCount: outcome.triggerCount,
        });
        startMessagePromise = message.channel.send(v2Payload(startCard)).catch((err: unknown) => {
          logger.warn(
            { err, channelId: message.channelId },
            'Failed to send Happy Hour start card',
          );
          return null;
        });
        await startMessagePromise;
      } else if (outcome.type === 'rewarded') {
        await message.react('💎').catch(() => {});
      }
    }

    // 3. Reply-based Rep (+1, +rep, teşekkürler, sağol, etc.)
    if (!settings.replyRepEnabled || !message.reference?.messageId) {
      return;
    }

    const parsed = parseRepReply(message.content);
    if (!parsed) return;

    const targetMessage = await message.fetchReference().catch(() => null);
    if (!targetMessage || targetMessage.author.bot) return;

    if (targetMessage.author.id === message.author.id) {
      if (parsed.explicit) {
        const card = buildInfoCard({
          title: '🚫 Kendine Rep Verilemez',
          description: 'Kendi mesajına rep veremezsin.',
          color: UI_COLORS.rose,
        });
        await message.reply({
          ...v2Payload(card),
          allowedMentions: { repliedUser: false },
        });
      }
      return;
    }

    const result = await client.engagement.giveRep({
      guildId: message.guildId,
      fromUserId: message.author.id,
      toUserId: targetMessage.author.id,
      ...(parsed.reason !== undefined ? { reason: parsed.reason } : {}),
      source: 'reply',
    });

    if (!result.ok) {
      if (parsed.explicit && result.remainingMs) {
        const remaining = formatDurationTr(result.remainingMs);
        const description =
          result.code === 'TARGET_COOLDOWN'
            ? `<@${targetMessage.author.id}> kullanıcısına tekrar rep verebilmek için **${remaining}** beklemelisin.`
            : `Tekrar rep verebilmek için **${remaining}** beklemelisin.`;

        const card = buildInfoCard({
          title: '⏳ Rep Bekleme Süresi',
          description,
          color: UI_COLORS.amber,
        });
        await message.reply({
          ...v2Payload(card),
          allowedMentions: { repliedUser: false, users: [] },
        });
      }
      return;
    }

    await message.react(settings.repReactionEmoji).catch(() => {});
    void client.weekly.recordRep(message.guildId, targetMessage.author.id).catch(() => {});
    void client.gazette
      .recordRep(message.guildId, message.author.id, targetMessage.author.id)
      .catch(() => {});
    void client.blindBuddy
      .recordPartnerRep(message.guildId, message.author.id, targetMessage.author.id, client)
      .catch(() => {});

    const recipientProfile = await client.engagement.getProfile(
      message.guildId,
      targetMessage.author.id,
    );

    const repPayload = buildRepCardPayload({
      fromUserId: message.author.id,
      toUserId: targetMessage.author.id,
      toDisplayName: targetMessage.author.displayName,
      toAvatarUrl: targetMessage.author.displayAvatarURL({ size: 512 }),
      awardedPoints: result.awardedPoints,
      recipientRepCount: result.recipientRepCount,
      recipientVisoPoints: result.recipientVisoPoints,
      reason: parsed.explicit ? result.reason : null,
      tag: result.tag,
      repCardMessage: recipientProfile.repCardMessage,
      repCardImageUrl: recipientProfile.repCardImageUrl,
      repCardImageData: recipientProfile.repCardImageData,
      repCardColorHex: recipientProfile.repCardColorHex,
      sourceLabel: 'Yanıtla Rep • Kendi kartını /rep-kart ile özelleştirebilirsin',
      includeProfileButton: true,
    });

    await message.reply({
      ...repPayload,
      allowedMentions: { repliedUser: false, users: [targetMessage.author.id] },
    });

    await dispatchRepLog({
      client,
      logChannelId: settings.repLogChannelId,
      fromUser: message.author,
      toUser: targetMessage.author,
      awardedPoints: result.awardedPoints,
      recipientRepCount: result.recipientRepCount,
      recipientVisoPoints: result.recipientVisoPoints,
      reason: result.reason,
      tag: result.tag,
      repCardMessage: recipientProfile.repCardMessage,
      repCardImageUrl: recipientProfile.repCardImageUrl,
      repCardImageData: recipientProfile.repCardImageData,
      repCardColorHex: recipientProfile.repCardColorHex,
      sourceChannelId: message.channelId,
      sourceLabel: 'Kaynak: Mesaj Yanıtı',
    });
  },
};

export default messageCreateEvent;
