import {
  ActionRowBuilder,
  Collection,
  escapeMarkdown,
  Events,
  ModalBuilder,
  PermissionFlagsBits,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type RepliableInteraction,
} from 'discord.js';
import type { VisoClient } from '../client/VisoClient.js';
import { ECONOMY_CONFIG } from '../config/economy.js';
import {
  handleGazetteButton,
  handleGazetteModal,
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
import { buildVibeCheckCard } from '../utils/communitySocialUi.js';
import {
  buildEventConfigCard,
  buildQuickEventStartCard,
  buildQuickEventWinCard,
} from '../utils/eventUi.js';
import { buildHelpCard, buildSetupHealthCard, type HelpTab } from '../utils/helpUi.js';
import { logger } from '../utils/logger.js';
import {
  launchRandomEventRound,
  rescheduleGuildNumberGuess,
} from '../utils/numberGuessDispatcher.js';
import { buildShopCard } from '../utils/shopUi.js';
import { buildStarboardConfigCard } from '../utils/starboardUi.js';
import {
  buildInfoCard,
  buildLeaderboardCard,
  buildProfileCard,
  buildRepCardPayload,
  buildRepConfigCard,
  UI_COLORS,
  v2Payload,
} from '../utils/ui.js';
import { resolveDisplayNames } from '../utils/userNames.js';
import { buildVoiceConfigCard, buildVoiceStatusCard } from '../utils/voiceUi.js';
import {
  buildWeeklyChampionsCard,
  buildWeeklyConfigCard,
  buildWeeklyPersonalStatsCard,
} from '../utils/weeklyUi.js';
import { buildBoostCard, buildWelcomeCard, buildWelcomeConfigCard } from '../utils/welcomeUi.js';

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

  if (namespace === 'yardim') {
    const isAdmin = Boolean(interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild));
    if (arg1 === 'health') {
      if (!isAdmin) {
        await interaction.reply(
          v2Payload(
            buildInfoCard({
              title: '🔒 Yetki Yetersiz',
              description:
                'Kurulum kontrolünü yalnızca **Sunucuyu Yönet** yetkisine sahip yöneticiler görebilir.',
              color: UI_COLORS.rose,
            }),
            true,
          ),
        );
        return;
      }
      const [settings, gazette, buddy, vibe, rooms] = await Promise.all([
        client.engagement.getGuildSettings(interaction.guildId),
        client.gazette.getConfig(interaction.guildId),
        client.blindBuddy.getConfig(interaction.guildId),
        client.vibeCheck.getConfig(interaction.guildId),
        client.rooms.getAllRooms(),
      ]);
      const activeRoomsCount = rooms.filter((r) => r.guildId === interaction.guildId).length;
      await interaction.reply(
        v2Payload(buildSetupHealthCard({ settings, gazette, buddy, vibe, activeRoomsCount }), true),
      );
      return;
    }

    const tab: HelpTab =
      arg2 === 'rooms' || arg2 === 'shop' || arg2 === 'social' || arg2 === 'admin'
        ? arg2
        : 'economy';
    await interaction.update({
      components: [
        buildHelpCard({
          activeTab: tab,
          ...(interaction.guild?.name ? { guildName: interaction.guild.name } : {}),
          isAdmin,
        }),
      ],
      allowedMentions: { parse: [], users: [], roles: [] },
    });
    return;
  }

  if (namespace === 'quick') {
    if (arg1 === 'shop') {
      const [profile, settings, items, activePurchases] = await Promise.all([
        client.engagement.getProfile(interaction.guildId, interaction.user.id),
        client.engagement.getGuildSettings(interaction.guildId),
        client.shop.getItems(interaction.guildId),
        client.shop.getActivePurchases(interaction.guildId, interaction.user.id),
      ]);
      const card = buildShopCard({
        userId: interaction.user.id,
        avatarUrl: interaction.user.displayAvatarURL(),
        visoPoints: profile.visoPoints,
        items,
        activePurchases,
        mainChatChannelId: settings.mainChatChannelId,
        activeTab: 'perks',
      });
      await interaction.reply(v2Payload(card, true));
      return;
    }

    if (arg1 === 'vibe') {
      const [config, state] = await Promise.all([
        client.vibeCheck.getConfig(interaction.guildId),
        client.vibeCheck.getDayState(interaction.guildId),
      ]);
      await interaction.reply(v2Payload(buildVibeCheckCard({ config, state }), true));
      return;
    }

    if (arg1 === 'repcard_modal') {
      const profile = await client.engagement.getProfile(interaction.guildId, interaction.user.id);
      const input = new TextInputBuilder()
        .setCustomId('rep_card_message')
        .setLabel('Rep Kartı Mesajın (Kaldırmak için boş bırak)')
        .setPlaceholder('Örn: Her zaman yardıma hazırım! ✨')
        .setStyle(TextInputStyle.Short)
        .setMaxLength(ECONOMY_CONFIG.rep.maxCardMessageLength)
        .setRequired(false);
      if (profile.repCardMessage) {
        input.setValue(profile.repCardMessage.slice(0, ECONOMY_CONFIG.rep.maxCardMessageLength));
      }
      const modal = new ModalBuilder()
        .setCustomId('repcard-modal:edit')
        .setTitle('🎨 Rep Kartı Mesajını Düzenle')
        .addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(input));
      await interaction.showModal(modal);
      return;
    }
    return;
  }

  if (namespace === 'haftalik') {
    if (arg1 === 'refresh') {
      const [standings, settings] = await Promise.all([
        client.weekly.getStandings(interaction.guildId, undefined, 3),
        client.engagement.getGuildSettings(interaction.guildId),
      ]);
      const allIds = [
        ...standings.messages.map((e) => e.userId),
        ...standings.voiceMinutes.map((e) => e.userId),
        ...standings.repCount.map((e) => e.userId),
        ...standings.eventWins.map((e) => e.userId),
      ];
      const displayNames = await resolveDisplayNames(client, interaction.guild, allIds);
      const card = buildWeeklyChampionsCard({
        standings,
        rewardPoints: settings.weeklyRewardPoints,
        displayNames,
      });
      await interaction.update({
        components: [card],
        allowedMentions: { parse: [], users: [], roles: [] },
      });
      return;
    }

    if (arg1 === 'mystats') {
      const [standings, settings] = await Promise.all([
        client.weekly.getStandings(interaction.guildId, undefined, 3),
        client.engagement.getGuildSettings(interaction.guildId),
      ]);
      const stats = await client.weekly.getUserWeeklyStats(
        interaction.guildId,
        interaction.user.id,
        standings.weekKey,
      );
      const card = buildWeeklyPersonalStatsCard({
        weekKey: standings.weekKey,
        userId: interaction.user.id,
        displayName: escapeMarkdown(interaction.user.displayName),
        stats,
        standings,
        rewardPoints: settings.weeklyRewardPoints,
      });
      await interaction.reply(v2Payload(card, true));
      return;
    }
    return;
  }

  if (namespace === 'ses' && arg1 === 'refresh' && interaction.guild) {
    const [profile, settings, member] = await Promise.all([
      client.engagement.getProfile(interaction.guildId, interaction.user.id),
      client.engagement.getGuildSettings(interaction.guildId),
      interaction.guild.members.fetch(interaction.user.id),
    ]);
    const userStatusText = client.voiceActivity.describeMemberVoiceStatus(
      member,
      interaction.guild,
      settings,
    );
    const liveChannels = client.voiceActivity.getLiveVoiceChannels(interaction.guild);
    const card = buildVoiceStatusCard({
      userId: interaction.user.id,
      displayName: escapeMarkdown(interaction.user.displayName),
      profile,
      settings,
      userStatusText,
      liveChannels,
    });
    await interaction.update({
      components: [card],
      allowedMentions: { parse: [], users: [], roles: [] },
    });
    return;
  }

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
      winnerName: escapeMarkdown(interaction.user.displayName),
      answerDisplay: outcome.answerDisplay,
      attempts: outcome.attempts,
      elapsedMs: outcome.elapsedMs,
      rewardPoints: outcome.rewardPoints,
      totalVisoPoints: outcome.totalVisoPoints,
    });
    await interaction.followUp(v2Payload(winCard));
    return;
  }

  if (namespace === 'siralama') {
    const category: LeaderboardCategory =
      arg1 === 'visopuan' || arg1 === 'seri' || arg1 === 'ses' ? arg1 : 'rep';
    const [entries, viewerRank] = await Promise.all([
      client.engagement.getLeaderboard(interaction.guildId, category, 10),
      client.engagement.getLeaderboardRank(interaction.guildId, interaction.user.id, category),
    ]);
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
          viewerRank,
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

    const [profile, recentReps, recentTransactions, tagCounts, settings] = await Promise.all([
      client.engagement.getProfile(interaction.guildId, targetUser.id),
      client.engagement.getRecentRepLogs(interaction.guildId, targetUser.id, 5),
      client.engagement.getRecentPointTransactions(interaction.guildId, targetUser.id, 6),
      client.engagement.getRepTagCounts(interaction.guildId, targetUser.id),
      client.engagement.getGuildSettings(interaction.guildId),
    ]);

    const txGiverIds = recentTransactions
      .filter((tx) => tx.reason.startsWith('rep_received:'))
      .map((tx) => tx.reason.slice('rep_received:'.length));

    const displayNames = await resolveDisplayNames(client, interaction.guild, [
      ...recentReps.map((r) => r.fromUserId),
      ...txGiverIds,
    ]);

    let repCooldownInfo: string | undefined;
    if (targetUser.id === interaction.user.id) {
      const readyAt = profile.lastRepGivenAt
        ? profile.lastRepGivenAt + settings.repGiverCooldownMs
        : 0;
      repCooldownInfo =
        readyAt <= Date.now()
          ? '✅ Hazır! (`/rep` veya `+1`)'
          : `⏳ <t:${Math.floor(readyAt / 1000)}:R>`;
    }

    const card = buildProfileCard({
      username: targetUser.displayName,
      avatarUrl: targetUser.displayAvatarURL(),
      profile,
      recentReps,
      recentTransactions,
      tagCounts,
      activeTab: tab,
      displayNames,
      ...(repCooldownInfo ? { repCooldownInfo } : {}),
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
    namespace === 'haftalikayar' ||
    namespace === 'etkinlikayar'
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
    if (namespace === 'etkinlikayar') {
      if (arg1 === 'start_now') {
        if (!current.eventChannelId) {
          await interaction.reply(
            v2Payload(
              buildInfoCard({
                title: '⚠️ Etkinlik Kanalı Ayarlı Değil',
                description: 'Önce `/etkinlik-ayar kanal` ile etkinlik kanalını ayarla.',
                color: UI_COLORS.amber,
              }),
              true,
            ),
          );
          return;
        }
        const res = await launchRandomEventRound(
          client,
          interaction.guildId,
          current.eventChannelId,
          {
            mentionRole: false,
          },
        );
        await interaction.reply(
          v2Payload(
            buildInfoCard({
              title: res.ok ? '🎲 Rastgele Etkinlik Başlatıldı!' : '⚠️ Başlatılamadı',
              description: res.ok
                ? `<#${current.eventChannelId}> kanalında etiketsiz rastgele bir etkinlik turu başlatıldı!`
                : res.message,
              color: res.ok ? UI_COLORS.emerald : UI_COLORS.amber,
            }),
            true,
          ),
        );
        return;
      }

      const updated =
        arg1 === 'toggle_mode'
          ? await client.engagement.updateGuildSettings(interaction.guildId, {
              autoEventMode: current.autoEventMode === 'guess_only' ? 'all' : 'guess_only',
            })
          : await client.engagement.updateGuildSettings(interaction.guildId, {
              guessEnabled: !current.guessEnabled,
            });
      await rescheduleGuildNumberGuess(client, interaction.guildId);
      await interaction.update({
        components: [buildEventConfigCard(updated)],
      });
      return;
    }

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
      if (arg1 === 'test_welcome' && interaction.guild) {
        const card = buildWelcomeCard({
          userId: interaction.user.id,
          displayName: interaction.user.displayName,
          avatarUrl: interaction.user.displayAvatarURL({ size: 256 }),
          serverName: interaction.guild.name,
          memberCount: interaction.guild.memberCount,
          accountCreatedAtMs: interaction.user.createdTimestamp,
          messageTemplate: current.welcomeMessage,
          autoRoleId: current.welcomeAutoRoleId,
          isTest: true,
        });
        await interaction.reply(v2Payload(card, true));
        return;
      }

      if (arg1 === 'test_boost' && interaction.guild) {
        const profile = await client.engagement.getProfile(
          interaction.guildId,
          interaction.user.id,
        );
        const card = buildBoostCard({
          userId: interaction.user.id,
          displayName: interaction.user.displayName,
          avatarUrl: interaction.user.displayAvatarURL({ size: 256 }),
          serverName: interaction.guild.name,
          memberCount: interaction.guild.memberCount,
          boostCount: interaction.guild.premiumSubscriptionCount ?? 1,
          rewardPoints: current.boostRewardPoints,
          totalVisoPoints: profile.visoPoints,
          messageTemplate: current.boostMessage,
          isTest: true,
        });
        await interaction.reply(v2Payload(card, true));
        return;
      }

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
    if (interaction.isAutocomplete()) {
      const client = interaction.client as VisoClient;
      const command = client.commands.get(interaction.commandName);
      if (!command?.autocomplete) return;
      try {
        await command.autocomplete(interaction);
      } catch (err) {
        logger.error(
          { err, commandName: interaction.commandName },
          'Error handling autocomplete interaction',
        );
      }
      return;
    }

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
        if (await handleGazetteModal(interaction)) {
          return;
        }
        if (
          interaction.customId === 'repcard-modal:edit' &&
          interaction.inGuild() &&
          interaction.guildId
        ) {
          const client = interaction.client as VisoClient;
          const rawMsg = interaction.fields.getTextInputValue('rep_card_message').trim();
          const updated = await client.engagement.updateRepCard(
            interaction.guildId,
            interaction.user.id,
            { repCardMessage: rawMsg.length > 0 ? rawMsg : null },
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
              isPreview: true,
              sourceLabel:
                '✅ Rep Kartı mesajın güncellendi! Fotoğraf için /rep-kart ayarla kullanabilirsin.',
            },
            true,
          );
          await interaction.reply(previewPayload);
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
