import type { ContainerBuilder, Guild, User } from 'discord.js';
import type { VisoClient } from '../client/VisoClient.js';
import { evaluateUserBadges } from '../config/badges.js';
import { buildProfileCard, type PointsFilter } from './ui.js';
import { resolveDisplayNames } from './userNames.js';

export async function renderUserProfileCard(params: {
  client: VisoClient;
  guild: Guild | null;
  guildId: string;
  targetUser: User;
  viewerUserId: string;
  activeTab: 'reps' | 'points';
  pointsFilter?: PointsFilter;
  pointsPage?: number;
}): Promise<ContainerBuilder> {
  const { client, guild, guildId, targetUser, viewerUserId, activeTab } = params;

  const [
    profile,
    recentReps,
    recentTransactions,
    tagCounts,
    settings,
    activePurchases,
    shopItems,
    activeRoom,
  ] = await Promise.all([
    client.engagement.getProfile(guildId, targetUser.id),
    client.engagement.getRecentRepLogs(guildId, targetUser.id, 5),
    client.engagement.getRecentPointTransactions(guildId, targetUser.id, 60),
    client.engagement.getRepTagCounts(guildId, targetUser.id),
    client.engagement.getGuildSettings(guildId),
    client.shop.getActivePurchases(guildId, targetUser.id),
    client.shop.getItems(guildId, { includeDisabled: true }),
    client.rooms.getRoomByOwner(guildId, targetUser.id),
  ]);

  const txGiverIds = recentTransactions
    .filter((tx) => tx.reason.startsWith('rep_received:'))
    .map((tx) => tx.reason.slice('rep_received:'.length));

  const displayNames = await resolveDisplayNames(client, guild, [
    ...recentReps.map((r) => r.fromUserId),
    ...txGiverIds,
  ]);

  let repCooldownInfo: string | undefined;
  if (targetUser.id === viewerUserId) {
    const readyAt = profile.lastRepGivenAt
      ? profile.lastRepGivenAt + settings.repGiverCooldownMs
      : 0;
    repCooldownInfo =
      readyAt <= Date.now()
        ? '✅ Hazır! (`/rep` veya `+1`)'
        : `⏳ <t:${Math.floor(readyAt / 1000)}:R>`;
  }

  const badgeSummary = evaluateUserBadges({ profile, activePurchases, activeRoom });
  const badgeRibbon =
    badgeSummary.unlocked.length > 0
      ? `${badgeSummary.unlocked.map((b) => b.emoji).join(' ')} \`(${badgeSummary.unlocked.length}/${badgeSummary.all.length})\``
      : `Henüz yok \`(0/${badgeSummary.all.length})\` — \`/rozetler\``;

  const itemByKey = new Map(shopItems.map((i) => [i.itemKey, i]));
  const activePerksLines: string[] = [];
  for (const purchase of activePurchases) {
    const meta = itemByKey.get(purchase.itemKey);
    const label = meta ? `${meta.emoji} **${meta.name}**` : `\`${purchase.itemKey}\``;
    const expiry =
      purchase.expiresAt === null ? '`Kalıcı`' : `<t:${Math.floor(purchase.expiresAt / 1000)}:R>`;
    activePerksLines.push(`${label} (${expiry})`);
  }
  if (activeRoom) {
    activePerksLines.push(
      `🎙️ **Özel Loca** (<#${activeRoom.channelId}> • <t:${Math.floor(activeRoom.expiresAt / 1000)}:R>)`,
    );
  }

  return buildProfileCard({
    username: targetUser.displayName,
    avatarUrl: targetUser.displayAvatarURL(),
    profile,
    recentReps,
    recentTransactions,
    tagCounts,
    activeTab,
    displayNames,
    badgeRibbon,
    activePerksLines,
    ...(repCooldownInfo ? { repCooldownInfo } : {}),
    ...(params.pointsFilter ? { pointsFilter: params.pointsFilter } : {}),
    ...(params.pointsPage !== undefined ? { pointsPage: params.pointsPage } : {}),
  });
}
