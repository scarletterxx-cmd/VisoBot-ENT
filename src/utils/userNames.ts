import { escapeMarkdown, type Client, type Guild } from 'discord.js';

/**
 * Resolves guild display names (falling back to global display names) for a list of user IDs,
 * escaping Markdown characters so they render cleanly as plain text without triggering Discord mentions.
 */
export async function resolveDisplayNames(
  client: Client,
  guild: Guild | null | undefined,
  userIds: Iterable<string>,
): Promise<Record<string, string>> {
  const uniqueIds = Array.from(new Set(userIds));
  const result: Record<string, string> = {};

  await Promise.all(
    uniqueIds.map(async (id) => {
      const cachedMember = guild?.members.cache.get(id);
      if (cachedMember) {
        result[id] = escapeMarkdown(cachedMember.displayName);
        return;
      }

      const cachedUser = client.users?.cache?.get(id);
      if (cachedUser) {
        result[id] = escapeMarkdown(cachedUser.displayName);
        return;
      }

      const fetchedMember = guild ? await guild.members.fetch(id).catch(() => null) : null;
      if (fetchedMember) {
        result[id] = escapeMarkdown(fetchedMember.displayName);
        return;
      }

      const fetchedUser = client.users?.fetch
        ? await client.users.fetch(id).catch(() => null)
        : null;
      if (fetchedUser) {
        result[id] = escapeMarkdown(fetchedUser.displayName);
        return;
      }

      result[id] = `Üye (${id.slice(-4)})`;
    }),
  );

  return result;
}
