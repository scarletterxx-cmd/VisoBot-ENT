import { Events } from 'discord.js';
import type { VisoClient } from '../client/VisoClient.js';
import type { BotEvent } from '../types/command.js';

export const messageReactionAddEvent: BotEvent<Events.MessageReactionAdd> = {
  name: Events.MessageReactionAdd,
  async execute(reaction, user) {
    const client = reaction.client as VisoClient;
    if (!user.bot && reaction.message.guildId) {
      void client.gazette.recordReaction(reaction.message.guildId, user.id).catch(() => {});
      const authorId = reaction.message.author?.id;
      if (authorId && !reaction.message.author?.bot && authorId !== user.id) {
        void client.blindBuddy
          .recordPartnerReaction(reaction.message.guildId, user.id, authorId, client)
          .catch(() => {});
      }
    }
    await client.starboard.handleReactionChange(reaction, user);
  },
};

export default messageReactionAddEvent;
