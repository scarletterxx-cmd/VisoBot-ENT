import { createServer, type Server } from 'node:http';
import { GatewayIntentBits, Partials } from 'discord.js';
import { VisoClient } from './client/VisoClient.js';
import { env } from './config/env.js';
import { createBotRepository } from './db/createRepository.js';
import type { BotRepository } from './db/repository.js';
import { loadCommands } from './handlers/commandHandler.js';
import { loadEvents } from './handlers/eventHandler.js';
import { BlindBuddyService } from './services/blindBuddyService.js';
import { EngagementService } from './services/engagementService.js';
import { GazetteService } from './services/gazetteService.js';
import { HappyHourService } from './services/happyHourService.js';
import { NumberGuessService } from './services/numberGuessService.js';
import { PrivateRoomService } from './services/privateRoomService.js';
import { QuickEventService } from './services/quickEventService.js';
import { ShopService } from './services/shopService.js';
import { StarboardService } from './services/starboardService.js';
import { VibeCheckService } from './services/vibeCheckService.js';
import { VoiceActivityService } from './services/voiceActivityService.js';
import { WeeklyChampionsService } from './services/weeklyChampionsService.js';
import { WordleService } from './services/wordleService.js';
import { logger } from './utils/logger.js';

let activeClient: VisoClient | null = null;
let activeRepo: BotRepository | null = null;
let healthServer: Server | null = null;
let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Shutting down bot gracefully...');

  if (activeClient) {
    activeClient.happyHour.dispose();
    activeClient.rooms.dispose();
    activeClient.numberGuess.dispose();
    activeClient.quickEvents.dispose();
    activeClient.shop.dispose();
    activeClient.voiceActivity.dispose();
    activeClient.weekly.dispose();
    activeClient.gazette.dispose();
    activeClient.blindBuddy.dispose();
    activeClient.vibeCheck.dispose();
    activeClient.wordle.dispose();
    await activeClient.destroy();
  }

  if (healthServer) {
    await new Promise<void>((resolve) => {
      healthServer?.close(() => resolve());
    });
  }

  if (activeRepo) {
    await activeRepo.close();
  }

  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => {
  logger.error({ err: reason }, 'Unhandled promise rejection');
});
process.on('uncaughtException', (err) => {
  logger.fatal({ err }, 'Uncaught exception');
  void shutdown('uncaughtException').finally(() => process.exit(1));
});

async function bootstrap(): Promise<void> {
  const { repository, backend } = await createBotRepository({
    mongoUri: env.MONGODB_URI,
    mongoDbName: env.MONGODB_DB_NAME,
    sqlitePath: env.DATABASE_PATH,
  });
  activeRepo = repository;

  const engagement = new EngagementService(repository, { timeZone: env.BOT_TIMEZONE });
  const happyHour = new HappyHourService(engagement);
  const rooms = new PrivateRoomService(repository, engagement);
  const numberGuess = new NumberGuessService(engagement);
  const quickEvents = new QuickEventService(engagement);
  const shop = new ShopService(repository, engagement);
  const gazette = new GazetteService(repository, engagement, {
    timeZone: env.BOT_TIMEZONE,
  });
  const blindBuddy = new BlindBuddyService(repository, engagement, {
    timeZone: env.BOT_TIMEZONE,
  });
  const vibeCheck = new VibeCheckService(repository, engagement, {
    timeZone: env.BOT_TIMEZONE,
  });
  const wordle = new WordleService(repository, engagement, {
    timeZone: env.BOT_TIMEZONE,
  });
  const starboard = new StarboardService(repository, engagement, {
    onFeatured: (guildId, authorId) => gazette.recordStarboard(guildId, authorId),
  });
  const weekly = new WeeklyChampionsService(repository, engagement, {
    timeZone: env.BOT_TIMEZONE,
  });
  const voiceActivity = new VoiceActivityService(engagement, {
    timeZone: env.BOT_TIMEZONE,
    onVoiceMinute: async (guildId, userId, minutes) => {
      await Promise.all([
        weekly.recordVoiceMinute(guildId, userId, minutes),
        gazette.recordVoiceMinute(guildId, userId, minutes),
      ]);
    },
    onVoiceChannelTick: async (guildId, participants) => {
      await blindBuddy.handleVoiceChannelTick(guildId, participants, 1);
    },
  });

  const client = new VisoClient(
    {
      intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.GuildMessageReactions,
        GatewayIntentBits.GuildVoiceStates,
        GatewayIntentBits.MessageContent,
      ],
      partials: [Partials.Message, Partials.Reaction, Partials.Channel],
      allowedMentions: { parse: [], repliedUser: false },
    },
    engagement,
    happyHour,
    rooms,
    numberGuess,
    shop,
    voiceActivity,
    quickEvents,
    starboard,
    weekly,
    gazette,
    blindBuddy,
    vibeCheck,
    wordle,
  );
  activeClient = client;

  if (env.PORT) {
    healthServer = createServer((req, res) => {
      if (req.url === '/' || req.url === '/health') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            status: 'ok',
            backend,
            ready: client.isReady(),
            guilds: client.guilds.cache.size,
          }),
        );
        return;
      }
      res.writeHead(404);
      res.end();
    });
    healthServer.listen(env.PORT, () => {
      logger.info({ port: env.PORT }, 'Health check HTTP server listening');
    });
  }

  await loadCommands(client);
  await loadEvents(client);
  await client.login(env.DISCORD_TOKEN);
}

bootstrap().catch((err: unknown) => {
  logger.fatal({ err }, 'Failed to start VisoBot');
  void shutdown('bootstrap_error').finally(() => process.exit(1));
});
