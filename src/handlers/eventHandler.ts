import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ClientEvents } from 'discord.js';
import type { VisoClient } from '../client/VisoClient.js';
import type { BotEvent } from '../types/command.js';
import { logger } from '../utils/logger.js';
import { loadModules } from '../utils/moduleLoader.js';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));

function isBotEvent(value: unknown): value is BotEvent {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<BotEvent>;
  return typeof candidate.name === 'string' && typeof candidate.execute === 'function';
}

/**
 * Discovers all Discord event handlers under {@link eventsDir} and attaches them to {@link client}.
 */
export async function loadEvents(
  client: VisoClient,
  eventsDir = path.resolve(CURRENT_DIR, '../events'),
): Promise<number> {
  const modules = await loadModules<unknown>(eventsDir);
  let count = 0;

  for (const { filePath, module } of modules) {
    if (!isBotEvent(module)) {
      logger.warn({ filePath }, 'Skipping event file without valid { name, execute } export');
      continue;
    }

    const listener = (...args: ClientEvents[typeof module.name]) => {
      Promise.resolve(module.execute(...args)).catch((err: unknown) => {
        logger.error({ err, event: module.name }, 'Unhandled error in event listener');
      });
    };

    if (module.once) {
      client.once(module.name, listener);
    } else {
      client.on(module.name, listener);
    }
    count += 1;
  }

  logger.info({ count }, 'Loaded event listeners');
  return count;
}
