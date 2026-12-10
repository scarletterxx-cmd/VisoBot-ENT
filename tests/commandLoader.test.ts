import { GatewayIntentBits } from 'discord.js';
import { describe, expect, it } from 'vitest';
import { VisoClient } from '../src/client/VisoClient.js';
import { createDatabase } from '../src/db/database.js';
import { SqliteRepository } from '../src/db/sqliteRepository.js';
import { loadCommands } from '../src/handlers/commandHandler.js';
import { EngagementService } from '../src/services/engagementService.js';
import { HappyHourService } from '../src/services/happyHourService.js';
import { NumberGuessService } from '../src/services/numberGuessService.js';
import { PrivateRoomService } from '../src/services/privateRoomService.js';
import { QuickEventService } from '../src/services/quickEventService.js';
import { ShopService } from '../src/services/shopService.js';
import { VoiceActivityService } from '../src/services/voiceActivityService.js';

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
    const client = new VisoClient(
      { intents: [GatewayIntentBits.Guilds] },
      engagement,
      happyHour,
      rooms,
      numberGuess,
      shop,
      voiceActivity,
      quickEvents,
    );

    const commands = await loadCommands(client);

    expect(commands.length).toBeGreaterThanOrEqual(17);
    for (const name of [
      'ping',
      'rep',
      'rep-kart',
      'gunluk',
      'profil',
      'siralama',
      'ses',
      'ses-ayar',
      'rep-ayar',
      'hosgeldin-ayar',
      'oda',
      'oda-ayar',
      'etkinlik',
      'etkinlik-ayar',
      'magaza',
      'magaza-ayar',
      'dev-test',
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
    await client.destroy();
    await repo.close();
  });
});
