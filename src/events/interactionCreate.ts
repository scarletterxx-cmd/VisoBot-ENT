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
import { handleWordleButton, handleWordleModal } from '../handlers/wordleInteractionHandler.js';
import type { LeaderboardCategory } from '../services/engagementService.js';
import { parseHexColor } from '../services/shopService.js';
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
  resetUnansweredEventStreak,
} from '../utils/numberGuessDispatcher.js';
import { renderUserProfileCard } from '../utils/profileBuilder.js';
import { buildShopCard } from '../utils/shopUi.js';
import { buildStarboardConfigCard } from '../utils/starboardUi.js';
import {
  buildInfoCard,
  buildLeaderboardCard,
  buildRepCardPayload,
  buildRepConfigCard,
  type PointsFilter,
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

  if (await handleWordleButton(interaction)) {
    return;
  }

  const client = interaction.client as VisoClient;
  const parts = interaction.customId.split(':');
  const [namespace, arg1, arg2] = parts;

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
      const [settings, gazette, buddy, vibe, wordle, rooms] = await Promise.all([
        client.engagement.getGuildSettings(interaction.guildId),
        client.gazette.getConfig(interaction.guildId),
        client.blindBuddy.getConfig(interaction.guildId),
        client.vibeCheck.getConfig(interaction.guildId),
        client.wordle.getConfig(interaction.guildId),
        client.rooms.getAllRooms(),
      ]);
      const activeRoomsCount = rooms.filter((r) => r.guildId === interaction.guildId).length;
      await interaction.reply(
        v2Payload(
          buildSetupHealthCard({ settings, gazette, buddy, vibe, wordle, activeRoomsCount }),
          true,
        ),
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
        settings,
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
      const msgInput = new TextInputBuilder()
        .setCustomId('rep_card_message')
        .setLabel('Rep Kartı Mesajın (Kaldırmak için boş bırak)')
        .setPlaceholder('Örn: Her zaman yardıma hazırım! ✨')
        .setStyle(TextInputStyle.Short)
        .setMaxLength(ECONOMY_CONFIG.rep.maxCardMessageLength)
        .setRequired(false);
      if (profile.repCardMessage) {
        msgInput.setValue(profile.repCardMessage.slice(0, ECONOMY_CONFIG.rep.maxCardMessageLength));
      }

      const colorInput = new TextInputBuilder()
        .setCustomId('rep_card_color')
        .setLabel('Kart Şerit Rengi Hex (Boş = Varsayılan Altın)')
        .setPlaceholder('#FF2E93')
        .setStyle(TextInputStyle.Short)
        .setMaxLength(7)
        .setRequired(false);
      if (profile.repCardColorHex) {
        colorInput.setValue(profile.repCardColorHex);
      }

      const modal = new ModalBuilder()
        .setCustomId('repcard-modal:edit')
        .setTitle('🎨 Rep Kartını Düzenle')
        .addComponents(
          new ActionRowBuilder<TextInputBuilder>().addComponents(msgInput),
          new ActionRowBuilder<TextInputBuilder>().addComponents(colorInput),
        );
      await interaction.showModal(modal);
      return;
    }
    return;
  }

  if (namespace === 'daily' && arg1 === 'toggle_reminder') {
    const profile = await client.engagement.getProfile(interaction.guildId, interaction.user.id);
    const nextOptIn = !profile.dailyReminderOptIn;
    await client.engagement.updateUserPreferences(interaction.guildId, interaction.user.id, {
      dailyReminderOptIn: nextOptIn,
    });
    await interaction.reply(
      v2Payload(
        buildInfoCard({
          title: nextOptIn ? '🔔 Seri Hatırlatıcı Açıldı!' : '🔕 Seri Hatırlatıcı Kapatıldı',
          description: nextOptIn
            ? 'Günlük serin **3+ gün** olduğunda ve saat **21:30**’a kadar `/günlük` almadığında sana özel DM hatırlatması gönderilecek!'
            : 'Günlük seri DM hatırlatması kapatıldı. İstediğin zaman tekrar açabilirsin.',
          color: nextOptIn ? UI_COLORS.emerald : UI_COLORS.amber,
        }),
        true,
      ),
    );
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
      await interaction.update({
        components: [buildQuickEventStartCard(outcome.round)],
      });
      const card = buildInfoCard({
        title: '❌ Yanlış Cevap',
        description: 'Maalesef bu seçenek doğru değil! Bir sonraki soruda bol şans.',
        color: UI_COLORS.rose,
      });
      await interaction.followUp(v2Payload(card, true));
      return;
    }

    resetUnansweredEventStreak(interaction.guildId, interaction.channelId);
    void client.weekly.recordEventWin(interaction.guildId, interaction.user.id).catch(() => {});
    const combo = await client.quickEvents.recordEventWinStreak(
      interaction.guildId,
      interaction.user.id,
    );
    await interaction.update({
      components: [
        buildQuickEventStartCard(outcome.round, {
          disabledButtons: true,
          revealCorrectIndex: outcome.round.correctIndex,
        }),
      ],
    });
    const winCard = buildQuickEventWinCard({
      eventType: 'bilgi',
      winnerId: interaction.user.id,
      winnerName: escapeMarkdown(interaction.user.displayName),
      answerDisplay: outcome.answerDisplay,
      attempts: outcome.attempts,
      elapsedMs: outcome.elapsedMs,
      rewardPoints: outcome.rewardPoints,
      totalVisoPoints: combo.totalVisoPoints ?? outcome.totalVisoPoints,
      comboStreak: combo.streak,
      comboBonus: combo.comboBonus,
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
    const rawFilter = parts[3];
    const pointsFilter: PointsFilter =
      rawFilter === 'in' || rawFilter === 'out' ? rawFilter : 'all';
    const parsedPage = Number(parts[4] ?? 0);
    const pointsPage = Number.isInteger(parsedPage) && parsedPage >= 0 ? parsedPage : 0;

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

    const card = await renderUserProfileCard({
      client,
      guild: interaction.guild,
      guildId: interaction.guildId,
      targetUser,
      viewerUserId: interaction.user.id,
      activeTab: tab,
      pointsFilter,
      pointsPage,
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
          : arg1 === 'toggle_quiet'
            ? await client.engagement.updateGuildSettings(interaction.guildId, {
                eventQuietHoursEnabled: !current.eventQuietHoursEnabled,
              })
            : arg1 === 'toggle_activity'
              ? await client.engagement.updateGuildSettings(interaction.guildId, {
                  eventRequireActivity: !current.eventRequireActivity,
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
      if (!command || command.kind === 'user_context' || !command.autocomplete) return;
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

    if (interaction.isUserContextMenuCommand()) {
      const client = interaction.client as VisoClient;
      const command = client.commands.get(interaction.commandName);
      if (!command || command.kind !== 'user_context') return;
      try {
        await command.execute(interaction);
      } catch (err) {
        logger.error(
          { err, commandName: interaction.commandName, userId: interaction.user.id },
          'Error executing user context menu command',
        );
        await replyUnexpectedError(interaction);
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
        if (await handleWordleModal(interaction)) {
          return;
        }
        if (
          interaction.customId === 'repcard-modal:edit' &&
          interaction.inGuild() &&
          interaction.guildId
        ) {
          const client = interaction.client as VisoClient;
          const rawMsg = interaction.fields.getTextInputValue('rep_card_message').trim();
          const rawColor = interaction.fields.getTextInputValue('rep_card_color').trim();

          let nextColorHex: string | null = null;
          if (rawColor.length > 0) {
            const parsed = parseHexColor(rawColor);
            if (!parsed) {
              await interaction.reply(
                v2Payload(
                  buildInfoCard({
                    title: '⚠️ Geçersiz Renk Kodu',
                    description:
                      'Kart rengi geçerli bir 6 haneli hex kodu olmalıdır (örn. `#FF2E93`) veya varsayılan altın renk için boş bırakılmalıdır.',
                    color: UI_COLORS.rose,
                  }),
                  true,
                ),
              );
              return;
            }
            nextColorHex = parsed;
          }

          const updated = await client.engagement.updateRepCard(
            interaction.guildId,
            interaction.user.id,
            {
              repCardMessage: rawMsg.length > 0 ? rawMsg : null,
              repCardColorHex: nextColorHex,
            },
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
              sourceLabel:
                '✅ Rep Kartın güncellendi! Fotoğraf için /rep-kart ayarla kullanabilirsin.',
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

    if (!command || command.kind === 'user_context') {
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
