import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { VisoClient } from '../client/VisoClient.js';
import type { AnyBotCommand } from '../types/command.js';
import { logger } from '../utils/logger.js';
import { loadModules } from '../utils/moduleLoader.js';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));

function isBotCommand(value: unknown): value is AnyBotCommand {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<AnyBotCommand>;
  return (
    typeof candidate.data?.name === 'string' &&
    typeof candidate.data?.toJSON === 'function' &&
    typeof candidate.execute === 'function'
  );
}

/**
 * Discovers all slash and context menu commands under {@link commandsDir} and registers them on {@link client} when provided.
 */
export async function loadCommands(
  client?: VisoClient,
  commandsDir = path.resolve(CURRENT_DIR, '../commands'),
): Promise<AnyBotCommand[]> {
  const modules = await loadModules<unknown>(commandsDir);
  const commands: AnyBotCommand[] = [];

  for (const { filePath, module } of modules) {
    if (!isBotCommand(module)) {
      logger.warn({ filePath }, 'Skipping command file without valid { data, execute } export');
      continue;
    }

    if (client) {
      client.commands.set(module.data.name, module);
    }
    commands.push(module);
  }

  logger.info({ count: commands.length }, 'Loaded application commands');
  return commands;
}
