import { randomInt } from 'node:crypto';
import { ECONOMY_CONFIG } from '../config/economy.js';
import {
  buildWordHint,
  generateMathChallenge,
  normalizeTurkishLoose,
  normalizeTurkishText,
  SCRAMBLE_WORDS,
  scrambleWord,
  shuffleTriviaOptions,
  TRIVIA_QUESTIONS,
} from '../config/eventBank.js';
import type { EngagementService } from './engagementService.js';

export type QuickEventType = 'kelime' | 'matematik' | 'bilgi';

export interface ActiveScrambleRound {
  type: 'kelime';
  id: string;
  guildId: string;
  channelId: string;
  word: string;
  scrambled: string;
  category: string;
  rewardPoints: number;
  attempts: number;
  startedAtMs: number;
  endsAtMs: number;
  hintTimer: ReturnType<typeof setTimeout> | null;
  timeoutTimer: ReturnType<typeof setTimeout>;
}

export interface ActiveMathRound {
  type: 'matematik';
  id: string;
  guildId: string;
  channelId: string;
  expression: string;
  answer: number;
  rewardPoints: number;
  attempts: number;
  startedAtMs: number;
  endsAtMs: number;
  timeoutTimer: ReturnType<typeof setTimeout>;
}

export interface ActiveTriviaRound {
  type: 'bilgi';
  id: string;
  guildId: string;
  channelId: string;
  question: string;
  category: string;
  options: [string, string, string, string];
  correctIndex: 0 | 1 | 2 | 3;
  rewardPoints: number;
  attempts: number;
  triedUserIds: Set<string>;
  startedAtMs: number;
  endsAtMs: number;
  timeoutTimer: ReturnType<typeof setTimeout>;
}

export type ActiveQuickRound = ActiveScrambleRound | ActiveMathRound | ActiveTriviaRound;

export type StartQuickEventResult =
  | { ok: true; round: ActiveQuickRound }
  | { ok: false; reason: 'ALREADY_ACTIVE'; existingChannelId: string };

export type QuickChatAnswerOutcome =
  | { type: 'none' }
  | {
      type: 'won';
      eventType: 'kelime' | 'matematik';
      answerDisplay: string;
      attempts: number;
      elapsedMs: number;
      rewardPoints: number;
      totalVisoPoints: number;
    };

export type TriviaClickOutcome =
  | { type: 'not_found' }
  | { type: 'already_tried' }
  | { type: 'wrong'; round: ActiveTriviaRound }
  | {
      type: 'won';
      round: ActiveTriviaRound;
      answerDisplay: string;
      attempts: number;
      elapsedMs: number;
      rewardPoints: number;
      totalVisoPoints: number;
    };

const INTEGER_RE = /^-?\d+$/;
const RECENT_HISTORY_LIMIT = 40;

export class QuickEventService {
  private readonly engagement: EngagementService;
  private readonly now: () => number;
  private readonly randomPick: (min: number, maxInclusive: number) => number;
  private readonly activeRounds = new Map<string, ActiveQuickRound>();
  private readonly recentTriviaByGuild = new Map<string, number[]>();
  private readonly recentScrambleByGuild = new Map<string, number[]>();
  private readonly winStreakByGuild = new Map<string, { userId: string; streak: number }>();
  private roundSeq = 0;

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

  async recordEventWinStreak(
    guildId: string,
    userId: string,
  ): Promise<{ streak: number; comboBonus: number; totalVisoPoints?: number }> {
    const prev = this.winStreakByGuild.get(guildId);
    const streak = prev && prev.userId === userId ? prev.streak + 1 : 1;
    this.winStreakByGuild.set(guildId, { userId, streak });

    if (streak < 2) {
      return { streak, comboBonus: 0 };
    }

    const comboBonus = streak >= 4 ? 5 : 3;
    const totalVisoPoints = await this.engagement.awardBonusPoints(
      guildId,
      userId,
      comboBonus,
      'event_combo',
    );
    return { streak, comboBonus, totalVisoPoints };
  }

  getActiveRound(guildId: string): ActiveQuickRound | null {
    return this.activeRounds.get(guildId) ?? null;
  }

  private clearRoundTimers(round: ActiveQuickRound): void {
    clearTimeout(round.timeoutTimer);
    if (round.type === 'kelime' && round.hintTimer) {
      clearTimeout(round.hintTimer);
      round.hintTimer = null;
    }
  }

  cancelRound(guildId: string): ActiveQuickRound | null {
    const existing = this.activeRounds.get(guildId);
    if (!existing) return null;
    this.clearRoundTimers(existing);
    this.activeRounds.delete(guildId);
    return existing;
  }

  private pickNonRepeatingIndex(
    historyMap: Map<string, number[]>,
    guildId: string,
    totalCount: number,
  ): number {
    if (totalCount <= 1) return 0;
    const recent = historyMap.get(guildId) ?? [];
    const maxHistory = Math.min(RECENT_HISTORY_LIMIT, totalCount - 1);

    let chosen = this.randomPick(0, totalCount - 1);
    for (let attempt = 0; attempt < 12; attempt += 1) {
      if (!recent.includes(chosen)) break;
      chosen = this.randomPick(0, totalCount - 1);
    }

    const nextHistory = [...recent, chosen].slice(-maxHistory);
    historyMap.set(guildId, nextHistory);
    return chosen;
  }

  startRound(params: {
    guildId: string;
    channelId: string;
    type: QuickEventType;
    rewardPoints?: number;
    durationMs?: number;
    onHint?: (round: ActiveScrambleRound, hintText: string) => void;
    onTimeout: (round: ActiveQuickRound) => void;
  }): StartQuickEventResult {
    const existing = this.activeRounds.get(params.guildId);
    if (existing) {
      return {
        ok: false,
        reason: 'ALREADY_ACTIVE',
        existingChannelId: existing.channelId,
      };
    }

    const rewardPoints = params.rewardPoints ?? ECONOMY_CONFIG.quickEvents.defaultRewardPoints;
    const durationMs = params.durationMs ?? ECONOMY_CONFIG.quickEvents.roundDurationMs;
    const startedAtMs = this.now();
    const endsAtMs = startedAtMs + durationMs;
    const id = String(++this.roundSeq);

    const createTimer = (roundRef: () => ActiveQuickRound) => {
      const timer = setTimeout(() => {
        const current = this.activeRounds.get(params.guildId);
        if (current !== roundRef()) return;
        this.clearRoundTimers(current);
        this.activeRounds.delete(params.guildId);
        params.onTimeout(current);
      }, durationMs);
      timer.unref();
      return timer;
    };

    let round: ActiveQuickRound;

    if (params.type === 'kelime') {
      const idx = this.pickNonRepeatingIndex(
        this.recentScrambleByGuild,
        params.guildId,
        SCRAMBLE_WORDS.length,
      );
      const entry = SCRAMBLE_WORDS[idx]!;
      const scrambled = scrambleWord(entry.word, (maxExcl) => this.randomPick(0, maxExcl - 1));
      const scrambleRound: ActiveScrambleRound = {
        type: 'kelime',
        id,
        guildId: params.guildId,
        channelId: params.channelId,
        word: entry.word,
        scrambled,
        category: entry.category,
        rewardPoints,
        attempts: 0,
        startedAtMs,
        endsAtMs,
        hintTimer: null,
        timeoutTimer: null as unknown as ReturnType<typeof setTimeout>,
      };
      if (params.onHint && durationMs >= 20_000) {
        const onHint = params.onHint;
        const hintDelay = Math.floor(durationMs / 2);
        const hintTimer = setTimeout(() => {
          const current = this.activeRounds.get(params.guildId);
          if (current !== scrambleRound) return;
          scrambleRound.hintTimer = null;
          onHint(scrambleRound, buildWordHint(scrambleRound.word));
        }, hintDelay);
        hintTimer.unref();
        scrambleRound.hintTimer = hintTimer;
      }
      scrambleRound.timeoutTimer = createTimer(() => scrambleRound);
      round = scrambleRound;
    } else if (params.type === 'matematik') {
      const challenge = generateMathChallenge(this.randomPick);
      round = {
        type: 'matematik',
        id,
        guildId: params.guildId,
        channelId: params.channelId,
        expression: challenge.expression,
        answer: challenge.answer,
        rewardPoints,
        attempts: 0,
        startedAtMs,
        endsAtMs,
        timeoutTimer: null as unknown as ReturnType<typeof setTimeout>,
      };
      round.timeoutTimer = createTimer(() => round);
    } else {
      const idx = this.pickNonRepeatingIndex(
        this.recentTriviaByGuild,
        params.guildId,
        TRIVIA_QUESTIONS.length,
      );
      const q = TRIVIA_QUESTIONS[idx]!;
      const shuffled = shuffleTriviaOptions(q, (maxExcl) => this.randomPick(0, maxExcl - 1));
      round = {
        type: 'bilgi',
        id,
        guildId: params.guildId,
        channelId: params.channelId,
        question: q.question,
        category: q.category,
        options: shuffled.options,
        correctIndex: shuffled.correctIndex,
        rewardPoints,
        attempts: 0,
        triedUserIds: new Set<string>(),
        startedAtMs,
        endsAtMs,
        timeoutTimer: null as unknown as ReturnType<typeof setTimeout>,
      };
      round.timeoutTimer = createTimer(() => round);
    }

    this.activeRounds.set(params.guildId, round);
    return { ok: true, round };
  }

  async handleChatAnswer(params: {
    guildId: string;
    channelId: string;
    userId: string;
    content: string;
  }): Promise<QuickChatAnswerOutcome> {
    const round = this.activeRounds.get(params.guildId);
    if (!round || round.channelId !== params.channelId || round.type === 'bilgi') {
      return { type: 'none' };
    }

    if (this.now() >= round.endsAtMs) {
      return { type: 'none' };
    }

    const trimmed = params.content.trim();
    if (!trimmed) return { type: 'none' };

    if (round.type === 'kelime') {
      // Ignore long chat sentences that are clearly not single-word guesses
      if (trimmed.includes(' ') && trimmed.length > round.word.length + 6) {
        return { type: 'none' };
      }
      round.attempts += 1;
      const exactMatch = normalizeTurkishText(trimmed) === normalizeTurkishText(round.word);
      const looseMatch = normalizeTurkishLoose(trimmed) === normalizeTurkishLoose(round.word);
      if (!exactMatch && !looseMatch) {
        return { type: 'none' };
      }

      this.clearRoundTimers(round);
      this.activeRounds.delete(params.guildId);
      const elapsedMs = Math.max(0, this.now() - round.startedAtMs);
      const totalVisoPoints = await this.engagement.awardBonusPoints(
        params.guildId,
        params.userId,
        round.rewardPoints,
        'event_kelime',
      );
      return {
        type: 'won',
        eventType: 'kelime',
        answerDisplay: round.word,
        attempts: round.attempts,
        elapsedMs,
        rewardPoints: round.rewardPoints,
        totalVisoPoints,
      };
    }

    if (!INTEGER_RE.test(trimmed)) {
      return { type: 'none' };
    }

    round.attempts += 1;
    const numeric = Number(trimmed);
    if (!Number.isSafeInteger(numeric) || numeric !== round.answer) {
      return { type: 'none' };
    }

    this.clearRoundTimers(round);
    this.activeRounds.delete(params.guildId);
    const elapsedMs = Math.max(0, this.now() - round.startedAtMs);
    const totalVisoPoints = await this.engagement.awardBonusPoints(
      params.guildId,
      params.userId,
      round.rewardPoints,
      'event_matematik',
    );
    return {
      type: 'won',
      eventType: 'matematik',
      answerDisplay: String(round.answer),
      attempts: round.attempts,
      elapsedMs,
      rewardPoints: round.rewardPoints,
      totalVisoPoints,
    };
  }

  async handleTriviaClick(params: {
    guildId: string;
    channelId: string;
    roundId: string;
    userId: string;
    choiceIndex: number;
  }): Promise<TriviaClickOutcome> {
    const round = this.activeRounds.get(params.guildId);
    if (
      !round ||
      round.type !== 'bilgi' ||
      round.id !== params.roundId ||
      round.channelId !== params.channelId ||
      this.now() >= round.endsAtMs
    ) {
      return { type: 'not_found' };
    }

    if (round.triedUserIds.has(params.userId)) {
      return { type: 'already_tried' };
    }

    round.triedUserIds.add(params.userId);
    round.attempts += 1;

    if (params.choiceIndex !== round.correctIndex) {
      return { type: 'wrong', round };
    }

    this.clearRoundTimers(round);
    this.activeRounds.delete(params.guildId);
    const elapsedMs = Math.max(0, this.now() - round.startedAtMs);
    const totalVisoPoints = await this.engagement.awardBonusPoints(
      params.guildId,
      params.userId,
      round.rewardPoints,
      'event_bilgi',
    );
    return {
      type: 'won',
      round,
      answerDisplay: round.options[round.correctIndex],
      attempts: round.attempts,
      elapsedMs,
      rewardPoints: round.rewardPoints,
      totalVisoPoints,
    };
  }

  dispose(): void {
    for (const round of this.activeRounds.values()) {
      this.clearRoundTimers(round);
    }
    this.activeRounds.clear();
    this.recentTriviaByGuild.clear();
    this.recentScrambleByGuild.clear();
    this.winStreakByGuild.clear();
  }
}
