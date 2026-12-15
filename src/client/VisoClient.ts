import { Client, Collection, type ClientOptions } from 'discord.js';
import type { BlindBuddyService } from '../services/blindBuddyService.js';
import type { EngagementService } from '../services/engagementService.js';
import type { GazetteService } from '../services/gazetteService.js';
import type { HappyHourService } from '../services/happyHourService.js';
import type { NumberGuessService } from '../services/numberGuessService.js';
import type { PrivateRoomService } from '../services/privateRoomService.js';
import type { QuickEventService } from '../services/quickEventService.js';
import type { ShopService } from '../services/shopService.js';
import type { StarboardService } from '../services/starboardService.js';
import type { VibeCheckService } from '../services/vibeCheckService.js';
import type { VoiceActivityService } from '../services/voiceActivityService.js';
import type { WeeklyChampionsService } from '../services/weeklyChampionsService.js';
import type { WordleService } from '../services/wordleService.js';
import type { AnyBotCommand } from '../types/command.js';

export class VisoClient extends Client {
  public readonly commands = new Collection<string, AnyBotCommand>();
  public readonly cooldowns = new Collection<string, Collection<string, number>>();
  public readonly engagement: EngagementService;
  public readonly happyHour: HappyHourService;
  public readonly rooms: PrivateRoomService;
  public readonly numberGuess: NumberGuessService;
  public readonly quickEvents: QuickEventService;
  public readonly shop: ShopService;
  public readonly voiceActivity: VoiceActivityService;
  public readonly starboard: StarboardService;
  public readonly weekly: WeeklyChampionsService;
  public readonly gazette: GazetteService;
  public readonly blindBuddy: BlindBuddyService;
  public readonly vibeCheck: VibeCheckService;
  public readonly wordle: WordleService;

  constructor(
    options: ClientOptions,
    engagement: EngagementService,
    happyHour: HappyHourService,
    rooms: PrivateRoomService,
    numberGuess: NumberGuessService,
    shop: ShopService,
    voiceActivity: VoiceActivityService,
    quickEvents: QuickEventService,
    starboard: StarboardService,
    weekly: WeeklyChampionsService,
    gazette: GazetteService,
    blindBuddy: BlindBuddyService,
    vibeCheck: VibeCheckService,
    wordle: WordleService,
  ) {
    super(options);
    this.engagement = engagement;
    this.happyHour = happyHour;
    this.rooms = rooms;
    this.numberGuess = numberGuess;
    this.shop = shop;
    this.voiceActivity = voiceActivity;
    this.quickEvents = quickEvents;
    this.starboard = starboard;
    this.weekly = weekly;
    this.gazette = gazette;
    this.blindBuddy = blindBuddy;
    this.vibeCheck = vibeCheck;
    this.wordle = wordle;
  }
}
