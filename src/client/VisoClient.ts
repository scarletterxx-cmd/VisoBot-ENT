import { Client, Collection, type ClientOptions } from 'discord.js';
import type { EngagementService } from '../services/engagementService.js';
import type { HappyHourService } from '../services/happyHourService.js';
import type { NumberGuessService } from '../services/numberGuessService.js';
import type { PrivateRoomService } from '../services/privateRoomService.js';
import type { ShopService } from '../services/shopService.js';
import type { SlashCommand } from '../types/command.js';

export class VisoClient extends Client {
  public readonly commands = new Collection<string, SlashCommand>();
  public readonly cooldowns = new Collection<string, Collection<string, number>>();
  public readonly engagement: EngagementService;
  public readonly happyHour: HappyHourService;
  public readonly rooms: PrivateRoomService;
  public readonly numberGuess: NumberGuessService;
  public readonly shop: ShopService;

  constructor(
    options: ClientOptions,
    engagement: EngagementService,
    happyHour: HappyHourService,
    rooms: PrivateRoomService,
    numberGuess: NumberGuessService,
    shop: ShopService,
  ) {
    super(options);
    this.engagement = engagement;
    this.happyHour = happyHour;
    this.rooms = rooms;
    this.numberGuess = numberGuess;
    this.shop = shop;
  }
}
