import { randomInt } from 'node:crypto';
import { ECONOMY_CONFIG } from '../config/economy.js';
import type { EngagementService, GuildSettings } from './engagementService.js';

export interface ActiveNumberGuessRound {
  guildId: string;
  channelId: string;
  min: number;
  max: number;
  secret: number;
  rewardPoints: number;
  attempts: number;
  startedAtMs: number;
  endsAtMs: number;
  lastGuessByUser: Map<string, number>;
  timeoutTimer: ReturnType<typeof setTimeout>;
}

export type StartRoundResult =
  | { ok: true; round: ActiveNumberGuessRound }
  | { ok: false; reason: 'ALREADY_ACTIVE' | 'INVALID_RANGE'; existingChannelId?: string };

export type GuessOutcome =
  | { type: 'none' }
  | { type: 'cooldown' }
  | { type: 'higher' }
  | { type: 'lower' }
  | {
      type: 'won';
      secret: number;
      attempts: number;
      elapsedMs: number;
      rewardPoints: number;
      totalVisoPoints: number;
    };

const INTEGER_RE = /^-?\d+$/;

export class NumberGuessService {
  private readonly engagement: EngagementService;
  private readonly now: () => number;
  private readonly randomPick: (min: number, maxInclusive: number) => number;
  private readonly activeRounds = new Map<string, ActiveNumberGuessRound>();
  private readonly autoTimers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(
    engagement: EngagementService,
    options?: {
      now?: () => number;
      randomPick?: (min: number, maxInclusive: number) => number;
    },
  ) {
    this.engagement = engagement;
    this.now = options?.now ?? (() => Date.now());
    this.randomPick =
      options?.randomPick ?? ((min, maxInclusive) => randomInt(min, maxInclusive + 1));
  }

  getActiveRound(guildId: string): ActiveNumberGuessRound | null {
    return this.activeRounds.get(guildId) ?? null;
  }

  cancelRound(guildId: string): ActiveNumberGuessRound | null {
    const existing = this.activeRounds.get(guildId);
    if (!existing) return null;
    clearTimeout(existing.timeoutTimer);
    this.activeRounds.delete(guildId);
    return existing;
  }

  startRound(params: {
    guildId: string;
    channelId: string;
    min?: number;
    max?: number;
    rewardPoints?: number;
    durationMs?: number;
    onTimeout: (round: ActiveNumberGuessRound) => void;
  }): StartRoundResult {
    const existing = this.activeRounds.get(params.guildId);
    if (existing) {
      return {
        ok: false,
        reason: 'ALREADY_ACTIVE',
        existingChannelId: existing.channelId,
      };
    }

    const min = params.min ?? ECONOMY_CONFIG.numberGuess.min;
    const max = params.max ?? ECONOMY_CONFIG.numberGuess.max;
    if (!Number.isInteger(min) || !Number.isInteger(max) || min >= max) {
      return { ok: false, reason: 'INVALID_RANGE' };
    }

    const rewardPoints = params.rewardPoints ?? ECONOMY_CONFIG.numberGuess.rewardPoints;
    const durationMs = params.durationMs ?? ECONOMY_CONFIG.numberGuess.roundDurationMs;
    const startedAtMs = this.now();
    const endsAtMs = startedAtMs + durationMs;
    const secret = this.randomPick(min, max);

    const round: ActiveNumberGuessRound = {
      guildId: params.guildId,
      channelId: params.channelId,
      min,
      max,
      secret,
      rewardPoints,
      attempts: 0,
      startedAtMs,
      endsAtMs,
      lastGuessByUser: new Map(),
      timeoutTimer: setTimeout(() => {
        const current = this.activeRounds.get(params.guildId);
        if (current !== round) return;
        this.activeRounds.delete(params.guildId);
        params.onTimeout(round);
      }, durationMs),
    };
    round.timeoutTimer.unref();

    this.activeRounds.set(params.guildId, round);
    return { ok: true, round };
  }

  async handleGuess(params: {
    guildId: string;
    channelId: string;
    userId: string;
    content: string;
  }): Promise<GuessOutcome> {
    const round = this.activeRounds.get(params.guildId);
    if (!round || round.channelId !== params.channelId) {
      return { type: 'none' };
    }

    const timestamp = this.now();
    if (timestamp >= round.endsAtMs) {
      return { type: 'none' };
    }

    const trimmed = params.content.trim();
    if (!INTEGER_RE.test(trimmed)) {
      return { type: 'none' };
    }

    const guess = Number(trimmed);
    if (!Number.isSafeInteger(guess) || guess < round.min || guess > round.max) {
      return { type: 'none' };
    }

    const lastGuessAt = round.lastGuessByUser.get(params.userId);
    if (
      lastGuessAt !== undefined &&
      timestamp - lastGuessAt < ECONOMY_CONFIG.numberGuess.guessCooldownMs
    ) {
      return { type: 'cooldown' };
    }

    round.lastGuessByUser.set(params.userId, timestamp);
    round.attempts += 1;

    if (guess === round.secret) {
      clearTimeout(round.timeoutTimer);
      this.activeRounds.delete(params.guildId);
      const totalVisoPoints = await this.engagement.awardBonusPoints(
        params.guildId,
        params.userId,
        round.rewardPoints,
        'number_guess',
      );
      return {
        type: 'won',
        secret: round.secret,
        attempts: round.attempts,
        elapsedMs: Math.max(0, timestamp - round.startedAtMs),
        rewardPoints: round.rewardPoints,
        totalVisoPoints,
      };
    }

    return { type: guess < round.secret ? 'higher' : 'lower' };
  }

  scheduleGuildAutoRound(
    settings: GuildSettings,
    onTrigger: (guildId: string) => Promise<void>,
  ): void {
    const existing = this.autoTimers.get(settings.guildId);
    if (existing) {
      clearTimeout(existing);
      this.autoTimers.delete(settings.guildId);
    }

    if (!settings.guessEnabled || !settings.eventChannelId) {
      return;
    }

    const timer = setTimeout(() => {
      this.autoTimers.delete(settings.guildId);
      void (async () => {
        const latest = await this.engagement.getGuildSettings(settings.guildId);
        if (!latest.guessEnabled || !latest.eventChannelId) return;

        try {
          await onTrigger(settings.guildId);
        } finally {
          const refreshed = await this.engagement.getGuildSettings(settings.guildId);
          this.scheduleGuildAutoRound(refreshed, onTrigger);
        }
      })();
    }, settings.guessIntervalMs);
    timer.unref();

    this.autoTimers.set(settings.guildId, timer);
  }

  dispose(): void {
    for (const round of this.activeRounds.values()) {
      clearTimeout(round.timeoutTimer);
    }
    this.activeRounds.clear();

    for (const timer of this.autoTimers.values()) {
      clearTimeout(timer);
    }
    this.autoTimers.clear();
  }
}
