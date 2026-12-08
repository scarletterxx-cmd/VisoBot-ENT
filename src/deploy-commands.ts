import { REST, Routes } from 'discord.js';
import { env } from './config/env.js';
import { loadCommands } from './handlers/commandHandler.js';
import { logger } from './utils/logger.js';

async function deployCommands(): Promise<void> {
  const commands = await loadCommands();
  const payload = commands.map((cmd) => cmd.data.toJSON());

  const rest = new REST().setToken(env.DISCORD_TOKEN);

  if (env.DISCORD_GUILD_ID) {
    logger.info(
      { count: payload.length, guildId: env.DISCORD_GUILD_ID },
      'Deploying guild slash commands...',
    );
    await rest.put(Routes.applicationGuildCommands(env.DISCORD_CLIENT_ID, env.DISCORD_GUILD_ID), {
      body: payload,
    });
    logger.info('Guild slash commands deployed successfully');
  } else {
    logger.info({ count: payload.length }, 'Deploying global slash commands...');
    await rest.put(Routes.applicationCommands(env.DISCORD_CLIENT_ID), {
      body: payload,
    });
    logger.info('Global slash commands deployed successfully');
  }
}

deployCommands().catch((err: unknown) => {
  logger.fatal({ err }, 'Failed to deploy slash commands');
  process.exit(1);
});
