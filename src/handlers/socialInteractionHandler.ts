import { PermissionFlagsBits, type ButtonInteraction } from 'discord.js';
import type { VisoClient } from '../client/VisoClient.js';
import { ECONOMY_CONFIG } from '../config/economy.js';
import type { VibeMoodKey } from '../db/types.js';
import { VIBE_MOODS } from '../services/vibeCheckService.js';
import {
  buildBlindBuddyCard,
  buildBlindBuddyConfigCard,
  buildVibeCheckCard,
  buildVibeCheckConfigCard,
} from '../utils/communitySocialUi.js';
import { buildInfoCard, UI_COLORS, v2Payload } from '../utils/ui.js';
import { resolveDisplayNames } from '../utils/userNames.js';

const VALID_MOODS = new Set<string>(VIBE_MOODS.map((m) => m.key));

export async function handleSocialButton(interaction: ButtonInteraction): Promise<boolean> {
  const [namespace, action, arg1, arg2] = interaction.customId.split(':');
  if (
    namespace !== 'buddy' &&
    namespace !== 'buddyayar' &&
    namespace !== 'vibe' &&
    namespace !== 'vibeayar'
  ) {
    return false;
  }

  if (!interaction.inGuild() || !interaction.guildId) return true;
  const client = interaction.client as VisoClient;

  // Admin toggles
  if (namespace === 'buddyayar' || namespace === 'vibeayar') {
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
      await interaction.reply(
        v2Payload(
          buildInfoCard({
            title: '🔒 Yetki Yetersiz',
            description: 'Bu ayarı değiştirmek için **Sunucuyu Yönet** yetkisine sahip olmalısın.',
            color: UI_COLORS.rose,
          }),
          true,
        ),
      );
      return true;
    }

    if (namespace === 'buddyayar') {
      const current = await client.blindBuddy.getConfig(interaction.guildId);
      const updated = await client.blindBuddy.updateConfig(interaction.guildId, {
        enabled: !current.enabled,
      });
      await interaction.update({ components: [buildBlindBuddyConfigCard(updated)] });
      return true;
    }

    const current = await client.vibeCheck.getConfig(interaction.guildId);
    const updated = await client.vibeCheck.updateConfig(interaction.guildId, {
      enabled: !current.enabled,
    });
    await interaction.update({ components: [buildVibeCheckConfigCard(updated)] });
    return true;
  }

  // Vibe Check live voting
  if (namespace === 'vibe' && action === 'vote' && arg1 && arg2) {
    if (!VALID_MOODS.has(arg2)) return true;
    const mood = arg2 as VibeMoodKey;
    const dayKey = arg1;

    const [config, res] = await Promise.all([
      client.vibeCheck.getConfig(interaction.guildId),
      client.vibeCheck.castVote({
        guildId: interaction.guildId,
        userId: interaction.user.id,
        mood,
        dayKey,
      }),
    ]);

    const updatedCard = buildVibeCheckCard({ config, state: res.state });
    await interaction.update({
      components: [updatedCard],
      allowedMentions: { parse: [], users: [], roles: [] },
    });

    const moodMeta = VIBE_MOODS.find((m) => m.key === mood);
    const rewardText =
      res.awardedPoints > 0
        ? `\n🎁 **+${res.awardedPoints} ${ECONOMY_CONFIG.currencyName}** hesabına eklendi!`
        : res.changedMood
          ? '\n🔄 Ruh halin güncellendi!'
          : '\n✅ Bugünkü oyun zaten kayıtlı.';

    await interaction.followUp(
      v2Payload(
        buildInfoCard({
          title: `${moodMeta?.emoji ?? '🌡️'} Vibe Kaydedildi`,
          description: `Bugünkü modun **${moodMeta?.label ?? mood}** olarak kaydedildi.${rewardText}`,
          color: UI_COLORS.purple,
        }),
        true,
      ),
    );
    return true;
  }

  // Blind Buddy buttons
  if (namespace === 'buddy') {
    const weekKey = arg1 || client.blindBuddy.getCurrentWeekKey();
    const config = await client.blindBuddy.getConfig(interaction.guildId);

    if (action === 'mine') {
      const state = await client.blindBuddy.getWeekState(interaction.guildId, weekKey);
      const myPair = state.pairs.find((p) => p.memberIds.includes(interaction.user.id));

      if (!myPair) {
        const inPool = state.signupUserIds.includes(interaction.user.id);
        await interaction.reply(
          v2Payload(
            buildInfoCard({
              title: inPool ? '🎲 Bekleme Havuzundasın!' : 'ℹ️ Henüz Katılmadın',
              description: inPool
                ? `Eşleştirme havuzundasın (\`${state.signupUserIds.length}\` kişi bekliyor). Eşleşme yapıldığında burada eşini ve ortak görevinizi görebilirsin!`
                : 'Bu hafta henüz eşleşme havuzuna katılmadın. **🎲 Beni Eşleştir** butonuna basarak katılabilirsin!',
              color: inPool ? UI_COLORS.cyan : UI_COLORS.amber,
            }),
            true,
          ),
        );
        return true;
      }

      const partnerIds = myPair.memberIds.filter((id) => id !== interaction.user.id);
      const displayNames = await resolveDisplayNames(client, interaction.guild, partnerIds);
      const partnerText = partnerIds
        .map((id) => `**${displayNames[id] ?? `Üye (${id.slice(-4)})`}**`)
        .join(' & ');

      await interaction.reply(
        v2Payload(
          buildInfoCard({
            title: '🤝 Bu Haftaki Eşleşmen',
            description: [
              `> 👥 **Eşin:** ${partnerText}`,
              `> 🎯 **Ortak Görev:** ${myPair.missionText}`,
              `> 📊 **Durum:** ${
                myPair.completed
                  ? `✅ Tamamlandı (+${config.rewardPoints} ${ECONOMY_CONFIG.currencyName} kazanıldı!)`
                  : `⏳ Onay: \`${myPair.confirmedBy.length}/${myPair.memberIds.length}\``
              }`,
            ].join('\n'),
            color: myPair.completed ? UI_COLORS.emerald : UI_COLORS.cyan,
          }),
          true,
        ),
      );
      return true;
    }

    if (action === 'toggle') {
      const outcome = await client.blindBuddy.toggleSignup(
        interaction.guildId,
        interaction.user.id,
        weekKey,
      );
      const state = await client.blindBuddy.getWeekState(interaction.guildId, weekKey);
      const allIds = [...state.signupUserIds, ...state.pairs.flatMap((p) => p.memberIds)];
      const displayNames = await resolveDisplayNames(client, interaction.guild, allIds);

      await interaction.update({
        components: [buildBlindBuddyCard({ config, state, displayNames })],
        allowedMentions: { parse: [], users: [], roles: [] },
      });

      let feedbackTitle: string;
      let feedbackDesc: string;
      if (outcome.status === 'already_paired') {
        feedbackTitle = '🤝 Zaten Eşleştin!';
        feedbackDesc = `Bu hafta zaten bir eşleşmen var! Görevini görmek için **🔍 Benim Eşleşmem** butonuna tıkla.`;
      } else if (outcome.status === 'left') {
        feedbackTitle = '👋 Havuzdan Çıktın';
        feedbackDesc =
          'Bu haftaki eşleşme havuzundan ayrıldın. İstediğin zaman tekrar katılabilirsin.';
      } else if (outcome.autoPaired) {
        const partnerIds = outcome.autoPaired.memberIds.filter((id) => id !== interaction.user.id);
        const partnerNames = partnerIds
          .map((id) => `**${displayNames[id] ?? `Üye (${id.slice(-4)})`}**`)
          .join(' & ');
        feedbackTitle = '🎉 Anında Eşleştin!';
        feedbackDesc = `Yeni eşin: ${partnerNames}\n🎯 **Ortak Görev:** ${outcome.autoPaired.missionText}\nBitirince ikiniz de **✅ Görevi Tamamladık** butonuna basın!`;
      } else {
        feedbackTitle = '✅ Havuza Katıldın!';
        feedbackDesc = `Eşleşme havuzuna eklendin (şu an \`${outcome.waitingCount}\` kişi bekliyor).`;
      }

      await interaction.followUp(
        v2Payload(
          buildInfoCard({
            title: feedbackTitle,
            description: feedbackDesc,
            color: UI_COLORS.cyan,
          }),
          true,
        ),
      );
      return true;
    }

    if (action === 'confirm') {
      const res = await client.blindBuddy.confirmMission(
        interaction.guildId,
        interaction.user.id,
        weekKey,
      );

      if (!res.ok) {
        await interaction.reply(
          v2Payload(
            buildInfoCard({
              title: '⚠️ Onaylanamadı',
              description: res.message,
              color: UI_COLORS.amber,
            }),
            true,
          ),
        );
        return true;
      }

      const state = await client.blindBuddy.getWeekState(interaction.guildId, weekKey);
      const allIds = [...state.signupUserIds, ...state.pairs.flatMap((p) => p.memberIds)];
      const displayNames = await resolveDisplayNames(client, interaction.guild, allIds);

      await interaction.update({
        components: [buildBlindBuddyCard({ config, state, displayNames })],
        allowedMentions: { parse: [], users: [], roles: [] },
      });

      await interaction.followUp(
        v2Payload(
          buildInfoCard({
            title: res.completed ? '🎉 Görev Tamamlandı!' : '✅ Onayın Alındı!',
            description: res.completed
              ? `Harikasınız! Ortak görev tamamlandı ve gruptaki herkese **+${res.rewardPoints} ${ECONOMY_CONFIG.currencyName}** dağıtıldı!`
              : `Onayın kaydedildi! Ödülün açılması için eşinin de **✅ Görevi Tamamladık** butonuna basması gerekiyor (${res.remainingConfirmations} kişi kaldı).`,
            color: res.completed ? UI_COLORS.emerald : UI_COLORS.cyan,
          }),
          true,
        ),
      );
      return true;
    }
  }

  return true;
}
