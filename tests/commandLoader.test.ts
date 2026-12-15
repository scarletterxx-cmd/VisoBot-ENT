import { GatewayIntentBits } from 'discord.js';
import { describe, expect, it } from 'vitest';
import { VisoClient } from '../src/client/VisoClient.js';
import { createDatabase } from '../src/db/database.js';
import { SqliteRepository } from '../src/db/sqliteRepository.js';
import { loadCommands } from '../src/handlers/commandHandler.js';
import { BlindBuddyService } from '../src/services/blindBuddyService.js';
import { EngagementService } from '../src/services/engagementService.js';
import { GazetteService } from '../src/services/gazetteService.js';
import { HappyHourService } from '../src/services/happyHourService.js';
import { NumberGuessService } from '../src/services/numberGuessService.js';
import { PrivateRoomService } from '../src/services/privateRoomService.js';
import { QuickEventService } from '../src/services/quickEventService.js';
import { ShopService } from '../src/services/shopService.js';
import { StarboardService } from '../src/services/starboardService.js';
import { VibeCheckService } from '../src/services/vibeCheckService.js';
import { VoiceActivityService } from '../src/services/voiceActivityService.js';
import { WeeklyChampionsService } from '../src/services/weeklyChampionsService.js';
import { WordleService } from '../src/services/wordleService.js';

describe('loadCommands', () => {
  it('discovers and registers all slash commands on VisoClient', async () => {
    const repo = new SqliteRepository(createDatabase(':memory:'));
    const engagement = new EngagementService(repo);
    const happyHour = new HappyHourService(engagement);
    const rooms = new PrivateRoomService(repo, engagement);
    const numberGuess = new NumberGuessService(engagement);
    const quickEvents = new QuickEventService(engagement);
    const shop = new ShopService(repo, engagement);
    const voiceActivity = new VoiceActivityService(engagement);
    const starboard = new StarboardService(repo, engagement);
    const weekly = new WeeklyChampionsService(repo, engagement);
    const gazette = new GazetteService(repo, engagement);
    const blindBuddy = new BlindBuddyService(repo, engagement);
    const vibeCheck = new VibeCheckService(repo, engagement);
    const wordle = new WordleService(repo, engagement);
    const client = new VisoClient(
      { intents: [GatewayIntentBits.Guilds] },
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

    const commands = await loadCommands(client);

    expect(commands.length).toBeGreaterThanOrEqual(33);
    for (const name of [
      'ping',
      'yardım',
      'rep',
      'rep-kart',
      'günlük',
      'profil',
      'rozetler',
      'sıralama',
      'ses',
      'ses-ayar',
      'rep-ayar',
      'hoşgeldin-ayar',
      'starboard-ayar',
      'haftanın-yıldızları',
      'haftalık-ayar',
      'gazete',
      'gazete-ayar',
      'eslesme',
      'eslesme-ayar',
      'vibe',
      'vibe-ayar',
      'wordle',
      'wordle-ayar',
      'oda',
      'oda-ayar',
      'etkinlik',
      'etkinlik-ayar',
      'mağaza',
      'mağaza-ayar',
      'özel-rol',
      'denetim-ayar',
      'dev-test',
      'VisoProfil Gör',
    ]) {
      expect(client.commands.has(name)).toBe(true);
      const cmd = client.commands.get(name);
      expect(cmd?.data.name).toBe(name);
      expect(typeof cmd?.execute).toBe('function');
    }

    happyHour.dispose();
    rooms.dispose();
    numberGuess.dispose();
    quickEvents.dispose();
    shop.dispose();
    voiceActivity.dispose();
    weekly.dispose();
    gazette.dispose();
    blindBuddy.dispose();
    vibeCheck.dispose();
    wordle.dispose();
    await client.destroy();
    await repo.close();
  });
});
