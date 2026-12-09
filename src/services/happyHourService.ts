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
  /** Latest message timestamp per userId within the sliding trigger window. */
  recentSenders: Map<string, number>;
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

  constructor(engagement: EngagementService, options?: { now?: () => number }) {
    this.engagement = engagement;
    this.now = options?.now ?? (() => Date.now());
  }

  private getState(key: string): ChannelState {
    let state = this.channels.get(key);
    if (!state) {
      state = {
        recentSenders: new Map<string, number>(),
        active: null,
        cooldownUntilMs: 0,
      };
      this.channels.set(key, state);
    }
    return state;
  }

  /**
   * Processes a non-bot guild message for Happy Hour triggers or active Happy Hour rewards.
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

    const cutoff = timestamp - ECONOMY_CONFIG.happyHour.triggerWindowMs;
    for (const [senderId, seenAt] of state.recentSenders) {
      if (seenAt < cutoff) {
        state.recentSenders.delete(senderId);
      }
    }

    state.recentSenders.set(userId, timestamp);

    if (state.recentSenders.size >= ECONOMY_CONFIG.happyHour.triggerUniqueUsers) {
      const triggerCount = state.recentSenders.size;
      state.recentSenders.clear();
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
