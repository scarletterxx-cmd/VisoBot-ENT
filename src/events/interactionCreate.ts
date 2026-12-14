import {
  Collection,
  Events,
  PermissionFlagsBits,
  type ButtonInteraction,
  type RepliableInteraction,
} from 'discord.js';
import type { VisoClient } from '../client/VisoClient.js';
import {
  handleGazetteButton,
  handleGazetteSelectMenu,
} from '../handlers/gazetteInteractionHandler.js';
import {
  handleRoomButton,
  handleRoomModal,
  handleRoomSelectMenu,
} from '../handlers/roomInteractionHandler.js';
import {
  handleShopButton,
  handleShopModal,
  handleShopSelectMenu,
} from '../handlers/shopInteractionHandler.js';
import { handleSocialButton } from '../handlers/socialInteractionHandler.js';
import type { LeaderboardCategory } from '../services/engagementService.js';
import type { BotEvent } from '../types/command.js';
import { buildQuickEventStartCard, buildQuickEventWinCard } from '../utils/eventUi.js';
import { logger } from '../utils/logger.js';
import { buildStarboardConfigCard } from '../utils/starboardUi.js';
import {
  buildInfoCard,
  buildLeaderboardCard,
  buildProfileCard,
  buildRepConfigCard,
  UI_COLORS,
  v2Payload,
} from '../utils/ui.js';
import { resolveDisplayNames } from '../utils/userNames.js';
import { buildVoiceConfigCard } from '../utils/voiceUi.js';
import { buildWeeklyConfigCard } from '../utils/weeklyUi.js';
import { buildWelcomeConfigCard } from '../utils/welcomeUi.js';

const DEFAULT_COOLDOWN_SECONDS = 3;

async function handleButtonInteraction(interaction: ButtonInteraction): Promise<void> {
  if (!interaction.inGuild() || !interaction.guildId) return;

  if (await handleRoomButton(interaction)) {
    return;
  }

  if (await handleShopButton(interaction)) {
    return;
  }

  if (await handleGazetteButton(interaction)) {
    return;
  }

  if (await handleSocialButton(interaction)) {
    return;
  }

  const client = interaction.client as VisoClient;
  const [namespace, arg1, arg2] = interaction.customId.split(':');

  if (namespace === 'trivia' && arg1 && arg2 !== undefined) {
    const choiceIndex = Number(arg2);
    const outcome = await client.quickEvents.handleTriviaClick({
      guildId: interaction.guildId,
      channelId: interaction.channelId,
      roundId: arg1,
      userId: interaction.user.id,
      choiceIndex,
    });

    if (outcome.type === 'not_found') {
      const card = buildInfoCard({
        title: '⏰ Süre Doldu',
        description: 'Bu bilgi yarışması turu zaten sona erdi.',
        color: UI_COLORS.amber,
      });
      await interaction.reply(v2Payload(card, true));
      return;
    }

    if (outcome.type === 'already_tried') {
      const card = buildInfoCard({
        title: '🚫 Hakkın Doldu',
        description: 'Bu soruda yalnızca 1 cevap hakkın bulunuyor.',
        color: UI_COLORS.amber,
      });
      await interaction.reply(v2Payload(card, true));
      return;
    }

    if (outcome.type === 'wrong') {
      const card = buildInfoCard({
        title: '❌ Yanlış Cevap',
        description: 'Maalesef bu seçenek doğru değil! Bir sonraki soruda bol şans.',
        color: UI_COLORS.rose,
      });
      await interaction.reply(v2Payload(card, true));
      return;
    }

    void client.weekly.recordEventWin(interaction.guildId, interaction.user.id).catch(() => {});
    await interaction.update({
      components: [buildQuickEventStartCard(outcome.round, { disabledButtons: true })],
    });
    const winCard = buildQuickEventWinCard({
      eventType: 'bilgi',
      winnerId: interaction.user.id,
      answerDisplay: outcome.answerDisplay,
      attempts: outcome.attempts,
      elapsedMs: outcome.elapsedMs,
      rewardPoints: outcome.rewardPoints,
      totalVisoPoints: outcome.totalVisoPoints,
    });
    await interaction.followUp({
      ...v2Payload(winCard),
      allowedMentions: { users: [interaction.user.id] },
    });
    return;
  }

  if (namespace === 'siralama') {
    const category: LeaderboardCategory =
      arg1 === 'visopuan' || arg1 === 'seri' || arg1 === 'ses' ? arg1 : 'rep';
    const entries = await client.engagement.getLeaderboard(interaction.guildId, category, 10);
    const [leaderAvatarUrl, displayNames] = await Promise.all([
      entries[0]
        ? client.users
            .fetch(entries[0].userId)
            .then((u) => u.displayAvatarURL())
            .catch(() => undefined)
        : Promise.resolve(undefined),
      resolveDisplayNames(
        client,
        interaction.guild,
        entries.map((e) => e.userId),
      ),
    ]);
    await interaction.update({
      components: [
        buildLeaderboardCard(category, entries, {
          leaderAvatarUrl,
          viewerUserId: interaction.user.id,
          guildName: interaction.guild?.name,
          displayNames,
        }),
      ],
      allowedMentions: { parse: [], users: [], roles: [] },
    });
    return;
  }

  if (namespace === 'profil' && arg1) {
    const isPreview = arg2 === 'preview';
    const tab = arg2 === 'points' ? 'points' : 'reps';
    const targetUser = await client.users.fetch(arg1).catch(() => null);
    if (!targetUser) {
      const card = buildInfoCard({
        title: '⚠️ Kullanıcı Bulunamadı',
        description: 'Bu kullanıcının profiline şu anda ulaşılamıyor.',
        color: UI_COLORS.rose,
      });
      await interaction.reply(v2Payload(card, true));
      return;
    }

    const [profile, recentReps, recentTransactions, tagCounts] = await Promise.all([
      client.engagement.getProfile(interaction.guildId, targetUser.id),
      client.engagement.getRecentRepLogs(interaction.guildId, targetUser.id, 5),
      client.engagement.getRecentPointTransactions(interaction.guildId, targetUser.id, 6),
      client.engagement.getRepTagCounts(interaction.guildId, targetUser.id),
    ]);

    const displayNames = await resolveDisplayNames(
      client,
      interaction.guild,
      recentReps.map((r) => r.fromUserId),
    );

    const card = buildProfileCard({
      username: targetUser.displayName,
      avatarUrl: targetUser.displayAvatarURL(),
      profile,
      recentReps,
      recentTransactions,
      tagCounts,
      activeTab: tab,
      displayNames,
    });

    if (isPreview) {
      await interaction.reply(v2Payload(card, true));
    } else {
      await interaction.update({
        components: [card],
        allowedMentions: { parse: [], users: [], roles: [] },
      });
    }
    return;
  }

  if (
    namespace === 'repayar' ||
    namespace === 'sesayar' ||
    namespace === 'hosgeldinayar' ||
    namespace === 'starboardayar' ||
    namespace === 'haftalikayar'
  ) {
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
      const card = buildInfoCard({
        title: '🔒 Yetki Yetersiz',
        description: 'Bu ayarları değiştirmek için **Sunucuyu Yönet** yetkisine sahip olmalısın.',
        color: UI_COLORS.rose,
      });
      await interaction.reply(v2Payload(card, true));
      return;
    }

    const current = await client.engagement.getGuildSettings(interaction.guildId);
    if (namespace === 'repayar') {
      const updated =
        arg1 === 'toggle_reply'
          ? await client.engagement.updateGuildSettings(interaction.guildId, {
              replyRepEnabled: !current.replyRepEnabled,
            })
          : await client.engagement.updateGuildSettings(interaction.guildId, {
              happyHourEnabled: !current.happyHourEnabled,
            });

      await interaction.update({
        components: [buildRepConfigCard(updated)],
      });
      return;
    }

    if (namespace === 'hosgeldinayar') {
      const updated =
        arg1 === 'toggle_welcome'
          ? await client.engagement.updateGuildSettings(interaction.guildId, {
              welcomeEnabled: !current.welcomeEnabled,
            })
          : await client.engagement.updateGuildSettings(interaction.guildId, {
              boostEnabled: !current.boostEnabled,
            });

      await interaction.update({
        components: [buildWelcomeConfigCard(updated)],
      });
      return;
    }

    if (namespace === 'starboardayar') {
      const updated = await client.engagement.updateGuildSettings(interaction.guildId, {
        starboardEnabled: !current.starboardEnabled,
      });
      await interaction.update({
        components: [buildStarboardConfigCard(updated)],
      });
      return;
    }

    if (namespace === 'haftalikayar') {
      const updated = await client.engagement.updateGuildSettings(interaction.guildId, {
        weeklyEnabled: !current.weeklyEnabled,
      });
      await interaction.update({
        components: [buildWeeklyConfigCard(updated)],
      });
      return;
    }

    const updated =
      arg1 === 'toggle_activity'
        ? await client.engagement.updateGuildSettings(interaction.guildId, {
            voiceActivityEnabled: !current.voiceActivityEnabled,
          })
        : arg1 === 'toggle_mention'
          ? await client.engagement.updateGuildSettings(interaction.guildId, {
              voiceHappyHourMentionUsers: !current.voiceHappyHourMentionUsers,
            })
          : await client.engagement.updateGuildSettings(interaction.guildId, {
              voiceHappyHourEnabled: !current.voiceHappyHourEnabled,
            });

    await interaction.update({
      components: [buildVoiceConfigCard(updated)],
    });
  }
}

async function replyUnexpectedError(interaction: RepliableInteraction): Promise<void> {
  const errorCard = buildInfoCard({
    title: '❌ Beklenmeyen Hata',
    description: 'İşlem çalıştırılırken bir sorun oluştu. Lütfen biraz sonra tekrar dene.',
    color: UI_COLORS.rose,
  });

  try {
    if (interaction.deferred) {
      await interaction.editReply(v2Payload(errorCard));
    } else if (interaction.replied) {
      await interaction.followUp(v2Payload(errorCard, true));
    } else {
      await interaction.reply(v2Payload(errorCard, true));
    }
  } catch (replyErr) {
    logger.debug({ err: replyErr }, 'Failed to send fallback error reply');
  }
}

export const interactionCreateEvent: BotEvent<Events.InteractionCreate> = {
  name: Events.InteractionCreate,
  async execute(interaction) {
    if (interaction.isButton()) {
      try {
        await handleButtonInteraction(interaction);
      } catch (err) {
        logger.error({ err, customId: interaction.customId }, 'Error handling button interaction');
        await replyUnexpectedError(interaction);
      }
      return;
    }

    if (interaction.isUserSelectMenu() || interaction.isStringSelectMenu()) {
      try {
        if (interaction.isStringSelectMenu() && (await handleShopSelectMenu(interaction))) {
          return;
        }
        if (interaction.isStringSelectMenu() && (await handleGazetteSelectMenu(interaction))) {
          return;
        }
        await handleRoomSelectMenu(interaction);
      } catch (err) {
        logger.error(
          { err, customId: interaction.customId },
          'Error handling select menu interaction',
        );
        await replyUnexpectedError(interaction);
      }
      return;
    }

    if (interaction.isModalSubmit()) {
      try {
        if (await handleShopModal(interaction)) {
          return;
        }
        await handleRoomModal(interaction);
      } catch (err) {
        logger.error({ err, customId: interaction.customId }, 'Error handling modal submission');
        await replyUnexpectedError(interaction);
      }
      return;
    }

    if (!interaction.isChatInputCommand()) return;

    const client = interaction.client as VisoClient;
    const command = client.commands.get(interaction.commandName);

    if (!command) {
      logger.warn({ commandName: interaction.commandName }, 'Unknown slash command invoked');
      return;
    }

    const cooldownSeconds = command.cooldown ?? DEFAULT_COOLDOWN_SECONDS;
    if (cooldownSeconds > 0) {
      let timestamps = client.cooldowns.get(command.data.name);
      if (!timestamps) {
        timestamps = new Collection<string, number>();
        client.cooldowns.set(command.data.name, timestamps);
      }

      const now = Date.now();
      const cooldownMs = cooldownSeconds * 1000;
      const expiresAt = timestamps.get(interaction.user.id);

      if (expiresAt !== undefined && now < expiresAt) {
        const remaining = ((expiresAt - now) / 1000).toFixed(1);
        const card = buildInfoCard({
          title: '⏱️ Biraz Yavaşla',
          description: `Bu komutu tekrar kullanmak için **${remaining} saniye** beklemelisin.`,
          color: UI_COLORS.amber,
        });
        await interaction.reply(v2Payload(card, true));
        return;
      }

      timestamps.set(interaction.user.id, now + cooldownMs);
      setTimeout(() => timestamps.delete(interaction.user.id), cooldownMs).unref();
    }

    try {
      await command.execute(interaction);
    } catch (err) {
      logger.error(
        {
          err,
          commandName: interaction.commandName,
          userId: interaction.user.id,
          guildId: interaction.guildId,
        },
        'Error executing slash command',
      );

      await replyUnexpectedError(interaction);
    }
  },
};

export default interactionCreateEvent;
