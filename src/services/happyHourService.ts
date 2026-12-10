import type { Message } from 'discord.js';
import { ECONOMY_CONFIG } from '../config/economy.js';
import { scheduleMessagesDeletion } from '../utils/messageCleanup.js';
import type { EngagementService } from './engagementService.js';

interface ActiveSession {
  endsAtMs: number;
  rewardedUsers: Set<string>;
  timer: ReturnType<typeof setTimeout>;
}

interface ChannelState {
  /** Clock minute bucket (`Math.floor(ms / 60_000)`) currently collecting senders. */
  currentMinuteBucket: number;
  /** Distinct non-bot users who spoke in `currentMinuteBucket`. */
  minuteSenders: Set<string>;
  /** Last clock minute bucket that already performed its single %8 trigger roll. */
  lastRolledMinuteBucket: number | null;
  active: ActiveSession | null;
  cooldownUntilMs: number;
}

export type HappyHourMessageOutcome =
  | { type: 'none' }
  | {
      type: 'started';
      endsAtMs: number;
      triggerCount: number;
      rewardPoints: number;
    }
  | {
      type: 'rewarded';
      awardedPoints: number;
      totalVisoPoints: number;
    };

export class HappyHourService {
  private readonly channels = new Map<string, ChannelState>();
  private readonly deleteTimers = new Set<ReturnType<typeof setTimeout>>();
  private readonly engagement: EngagementService;
  private readonly now: () => number;
  private readonly random: () => number;

  constructor(
    engagement: EngagementService,
    options?: { now?: () => number; random?: () => number },
  ) {
    this.engagement = engagement;
    this.now = options?.now ?? (() => Date.now());
    this.random = options?.random ?? (() => Math.random());
  }

  private getState(key: string): ChannelState {
    let state = this.channels.get(key);
    if (!state) {
      state = {
        currentMinuteBucket: -1,
        minuteSenders: new Set<string>(),
        lastRolledMinuteBucket: null,
        active: null,
        cooldownUntilMs: 0,
      };
      this.channels.set(key, state);
    }
    return state;
  }

  /**
   * Processes a non-bot guild message for Tatlı Saat triggers (3 distinct users in the same minute -> 8% chance once per minute)
   * or active Tatlı Saat rewards.
   */
  async handleMessage(params: {
    guildId: string;
    channelId: string;
    userId: string;
    onEnd: (winnerIds: string[]) => void;
  }): Promise<HappyHourMessageOutcome> {
    const { guildId, channelId, userId, onEnd } = params;
    const key = `${guildId}:${channelId}`;
    const state = this.getState(key);
    const timestamp = this.now();

    if (state.active) {
      if (timestamp >= state.active.endsAtMs) {
        clearTimeout(state.active.timer);
        const winners = Array.from(state.active.rewardedUsers);
        state.active = null;
        state.cooldownUntilMs = timestamp + ECONOMY_CONFIG.happyHour.cooldownMs;
        onEnd(winners);
        return { type: 'none' };
      }

      if (!state.active.rewardedUsers.has(userId)) {
        state.active.rewardedUsers.add(userId);
        const totalVisoPoints = await this.engagement.awardHappyHourBonus(
          guildId,
          userId,
          ECONOMY_CONFIG.happyHour.rewardPoints,
        );
        return {
          type: 'rewarded',
          awardedPoints: ECONOMY_CONFIG.happyHour.rewardPoints,
          totalVisoPoints,
        };
      }

      return { type: 'none' };
    }

    if (timestamp < state.cooldownUntilMs) {
      return { type: 'none' };
    }

    const minuteBucket = Math.floor(timestamp / ECONOMY_CONFIG.happyHour.triggerWindowMs);
    if (state.currentMinuteBucket !== minuteBucket) {
      state.currentMinuteBucket = minuteBucket;
      state.minuteSenders.clear();
    }

    state.minuteSenders.add(userId);

    if (
      state.minuteSenders.size >= ECONOMY_CONFIG.happyHour.triggerUniqueUsers &&
      state.lastRolledMinuteBucket !== minuteBucket
    ) {
      // Perform strictly one chance roll per clock minute once 3 distinct chatters speak.
      state.lastRolledMinuteBucket = minuteBucket;
      const chance = ECONOMY_CONFIG.happyHour.triggerChancePercent / 100;
      if (this.random() >= chance) {
        return { type: 'none' };
      }

      const triggerCount = state.minuteSenders.size;
      state.minuteSenders.clear();
      const endsAtMs = timestamp + ECONOMY_CONFIG.happyHour.durationMs;

      const timer = setTimeout(() => {
        const current = this.channels.get(key);
        if (!current?.active) return;
        const winners = Array.from(current.active.rewardedUsers);
        current.active = null;
        current.cooldownUntilMs = this.now() + ECONOMY_CONFIG.happyHour.cooldownMs;
        onEnd(winners);
      }, ECONOMY_CONFIG.happyHour.durationMs);
      timer.unref();

      state.active = {
        endsAtMs,
        rewardedUsers: new Set<string>(),
        timer,
      };

      return {
        type: 'started',
        endsAtMs,
        triggerCount,
        rewardPoints: ECONOMY_CONFIG.happyHour.rewardPoints,
      };
    }

    return { type: 'none' };
  }

  isActive(guildId: string, channelId: string): boolean {
    const state = this.channels.get(`${guildId}:${channelId}`);
    return Boolean(state?.active && this.now() < state.active.endsAtMs);
  }

  scheduleMessageDeletion(
    messages: Array<Message | null | undefined>,
    delayMs = ECONOMY_CONFIG.happyHour.messageDeleteDelayMs,
  ): void {
    scheduleMessagesDeletion(messages, delayMs, this.deleteTimers);
  }

  dispose(): void {
    for (const state of this.channels.values()) {
      if (state.active) {
        clearTimeout(state.active.timer);
        state.active = null;
      }
    }
    this.channels.clear();

    for (const timer of this.deleteTimers) {
      clearTimeout(timer);
    }
    this.deleteTimers.clear();
  }
}
