import type {
  Message,
  MessageReaction,
  PartialMessageReaction,
  PartialUser,
  User,
} from 'discord.js';
import type { BotRepository } from '../db/repository.js';
import { logger } from '../utils/logger.js';
import { buildStarboardCard } from '../utils/starboardUi.js';
import { v2Payload } from '../utils/ui.js';
import type { EngagementService } from './engagementService.js';

const CUSTOM_EMOJI_RE = /^<a?:([^:]+):(\d+)>$/;

export function matchesStarboardEmoji(
  reactionEmoji: { id: string | null; name: string | null },
  configuredEmoji: string,
): boolean {
  const trimmed = configuredEmoji.trim();
  const customMatch = CUSTOM_EMOJI_RE.exec(trimmed);
  if (customMatch) {
    const [, customName, customId] = customMatch;
    return reactionEmoji.id === customId || reactionEmoji.name === customName;
  }

  if (/^\d+$/.test(trimmed)) {
    return reactionEmoji.id === trimmed;
  }

  return reactionEmoji.name === trimmed || reactionEmoji.id === trimmed;
}

function extractFirstImageUrl(message: Message): string | null {
  for (const attachment of message.attachments.values()) {
    const contentType = attachment.contentType?.toLowerCase() ?? '';
    const lowerUrl = attachment.url.split('?')[0]?.toLowerCase() ?? '';
    if (contentType.startsWith('image/') || /\.(png|jpe?g|gif|webp)$/.test(lowerUrl)) {
      return attachment.url;
    }
  }

  for (const embed of message.embeds) {
    if (embed.image?.url) return embed.image.url;
    if (embed.thumbnail?.url) return embed.thumbnail.url;
  }

  return null;
}

export class StarboardService {
  private readonly repo: BotRepository;
  private readonly engagement: EngagementService;
  private readonly now: () => number;
  private readonly onFeatured?: (guildId: string, authorId: string) => Promise<void>;
  private readonly inFlight = new Set<string>();

  constructor(
    repo: BotRepository,
    engagement: EngagementService,
    options?: {
      now?: () => number;
      onFeatured?: (guildId: string, authorId: string) => Promise<void>;
    },
  ) {
    this.repo = repo;
    this.engagement = engagement;
    this.now = options?.now ?? (() => Date.now());
    if (options?.onFeatured) {
      this.onFeatured = options.onFeatured;
    }
  }

  async handleReactionChange(
    reactionInput: MessageReaction | PartialMessageReaction,
    user: User | PartialUser,
  ): Promise<void> {
    if (user.bot) return;

    const reaction = reactionInput.partial
      ? await reactionInput.fetch().catch(() => null)
      : reactionInput;
    if (!reaction) return;

    const message = reaction.message.partial
      ? await reaction.message.fetch().catch(() => null)
      : reaction.message;
    if (!message || !message.inGuild() || !message.guildId) return;
    if (message.author.bot) return;

    const settings = await this.engagement.getGuildSettings(message.guildId);
    if (!settings.starboardEnabled || !settings.starboardChannelId) return;
    if (message.channelId === settings.starboardChannelId) return;
    if (!matchesStarboardEmoji(reaction.emoji, settings.starboardEmoji)) return;

    const lockKey = `${message.guildId}:${message.id}`;
    if (this.inFlight.has(lockKey)) return;
    this.inFlight.add(lockKey);

    try {
      const reactedUsers = await reaction.users.fetch().catch(() => null);
      if (!reactedUsers) return;

      // Exclude bots and self-stars from qualifying count
      const starCount = reactedUsers.filter((u) => !u.bot && u.id !== message.author.id).size;

      const existing = await this.repo.getStarboardEntry(message.guildId, message.id);
      if (!existing && starCount < settings.starboardThreshold) {
        return;
      }

      const starboardChannel = await message.guild.channels
        .fetch(settings.starboardChannelId)
        .catch(() => null);
      if (!starboardChannel || !starboardChannel.isTextBased() || !('send' in starboardChannel)) {
        return;
      }

      const imageUrl = extractFirstImageUrl(message);
      const nowMs = this.now();

      if (existing) {
        const boardMsg = await starboardChannel.messages
          .fetch(existing.starboardMessageId)
          .catch(() => null);

        if (!boardMsg) {
          await this.repo.deleteStarboardEntry(message.guildId, message.id);
          return;
        }

        if (starCount < settings.starboardThreshold) {
          await boardMsg.delete().catch(() => {});
          await this.repo.deleteStarboardEntry(message.guildId, message.id);
          return;
        }

        const updatedCard = buildStarboardCard({
          emoji: settings.starboardEmoji,
          starCount,
          authorId: message.author.id,
          authorDisplayName: message.member?.displayName ?? message.author.displayName,
          authorAvatarUrl: message.author.displayAvatarURL({ size: 256 }),
          sourceChannelId: message.channelId,
          messageUrl: message.url,
          content: message.content,
          imageUrl,
          createdAtMs: message.createdTimestamp,
          rewardedPoints: existing.rewarded ? settings.starboardRewardPoints : 0,
        });

        await boardMsg.edit({ components: [updatedCard] }).catch((err: unknown) => {
          logger.debug(
            { err, messageId: existing.starboardMessageId },
            'Failed updating starboard card',
          );
        });
        await this.repo.upsertStarboardEntry({
          ...existing,
          starCount,
          updatedAt: nowMs,
        });
        return;
      }

      const rewardPoints = Math.max(0, settings.starboardRewardPoints);
      const card = buildStarboardCard({
        emoji: settings.starboardEmoji,
        starCount,
        authorId: message.author.id,
        authorDisplayName: message.member?.displayName ?? message.author.displayName,
        authorAvatarUrl: message.author.displayAvatarURL({ size: 256 }),
        sourceChannelId: message.channelId,
        messageUrl: message.url,
        content: message.content,
        imageUrl,
        createdAtMs: message.createdTimestamp,
        rewardedPoints: rewardPoints,
      });

      const posted = await starboardChannel
        .send({
          ...v2Payload(card),
          allowedMentions: { users: [] },
        })
        .catch((err: unknown) => {
          logger.warn(
            { err, guildId: message.guildId, channelId: settings.starboardChannelId },
            'Failed sending starboard card',
          );
          return null;
        });
      if (!posted) return;

      if (rewardPoints > 0) {
        await this.engagement.awardBonusPoints(
          message.guildId,
          message.author.id,
          rewardPoints,
          'starboard',
        );
      }

      await this.repo.upsertStarboardEntry({
        guildId: message.guildId,
        sourceChannelId: message.channelId,
        sourceMessageId: message.id,
        starboardMessageId: posted.id,
        authorId: message.author.id,
        starCount,
        rewarded: rewardPoints > 0,
        createdAt: nowMs,
        updatedAt: nowMs,
      });

      if (this.onFeatured) {
        await this.onFeatured(message.guildId, message.author.id).catch((err: unknown) => {
          logger.debug(
            { err, guildId: message.guildId },
            'Failed recording starboard gazette stat',
          );
        });
      }
    } finally {
      this.inFlight.delete(lockKey);
    }
  }
}
