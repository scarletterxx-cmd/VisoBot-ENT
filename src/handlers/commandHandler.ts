import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { VisoClient } from '../client/VisoClient.js';
import type { SlashCommand } from '../types/command.js';
import { logger } from '../utils/logger.js';
import { loadModules } from '../utils/moduleLoader.js';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));

function isSlashCommand(value: unknown): value is SlashCommand {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<SlashCommand>;
  return (
    typeof candidate.data?.name === 'string' &&
    typeof candidate.data?.toJSON === 'function' &&
    typeof candidate.execute === 'function'
  );
}

/**
 * Discovers all slash commands under {@link commandsDir} and registers them on {@link client} when provided.
 */
export async function loadCommands(
  client?: VisoClient,
  commandsDir = path.resolve(CURRENT_DIR, '../commands'),
): Promise<SlashCommand[]> {
  const modules = await loadModules<unknown>(commandsDir);
  const commands: SlashCommand[] = [];

  for (const { filePath, module } of modules) {
    if (!isSlashCommand(module)) {
      logger.warn({ filePath }, 'Skipping command file without valid { data, execute } export');
      continue;
    }

    if (client) {
      client.commands.set(module.data.name, module);
    }
    commands.push(module);
  }

  logger.info({ count: commands.length }, 'Loaded slash commands');
  return commands;
}
