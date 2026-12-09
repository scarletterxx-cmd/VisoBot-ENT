import { randomInt } from 'node:crypto';
import { ECONOMY_CONFIG } from '../config/economy.js';
import {
  generateMathChallenge,
  normalizeTurkishText,
  SCRAMBLE_WORDS,
  scrambleWord,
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
  endsAtMs: number;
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
      rewardPoints: number;
      totalVisoPoints: number;
    };

export type TriviaClickOutcome =
  | { type: 'not_found' }
  | { type: 'already_tried' }
  | { type: 'wrong' }
  | {
      type: 'won';
      round: ActiveTriviaRound;
      answerDisplay: string;
      attempts: number;
      rewardPoints: number;
      totalVisoPoints: number;
    };

const INTEGER_RE = /^-?\d+$/;

export class QuickEventService {
  private readonly engagement: EngagementService;
  private readonly now: () => number;
  private readonly randomPick: (min: number, maxInclusive: number) => number;
  private readonly activeRounds = new Map<string, ActiveQuickRound>();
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

  getActiveRound(guildId: string): ActiveQuickRound | null {
    return this.activeRounds.get(guildId) ?? null;
  }

  startRound(params: {
    guildId: string;
    channelId: string;
    type: QuickEventType;
    rewardPoints?: number;
    durationMs?: number;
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
    const endsAtMs = this.now() + durationMs;
    const id = String(++this.roundSeq);

    const createTimer = (roundRef: () => ActiveQuickRound) => {
      const timer = setTimeout(() => {
        const current = this.activeRounds.get(params.guildId);
        if (current !== roundRef()) return;
        this.activeRounds.delete(params.guildId);
        params.onTimeout(current);
      }, durationMs);
      timer.unref();
      return timer;
    };

    let round: ActiveQuickRound;

    if (params.type === 'kelime') {
      const entry = SCRAMBLE_WORDS[this.randomPick(0, SCRAMBLE_WORDS.length - 1)]!;
      const scrambled = scrambleWord(entry.word, (maxExcl) => this.randomPick(0, maxExcl - 1));
      round = {
        type: 'kelime',
        id,
        guildId: params.guildId,
        channelId: params.channelId,
        word: entry.word,
        scrambled,
        category: entry.category,
        rewardPoints,
        attempts: 0,
        endsAtMs,
        timeoutTimer: null as unknown as ReturnType<typeof setTimeout>,
      };
      round.timeoutTimer = createTimer(() => round);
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
        endsAtMs,
        timeoutTimer: null as unknown as ReturnType<typeof setTimeout>,
      };
      round.timeoutTimer = createTimer(() => round);
    } else {
      const q = TRIVIA_QUESTIONS[this.randomPick(0, TRIVIA_QUESTIONS.length - 1)]!;
      round = {
        type: 'bilgi',
        id,
        guildId: params.guildId,
        channelId: params.channelId,
        question: q.question,
        category: q.category,
        options: q.options,
        correctIndex: q.correctIndex,
        rewardPoints,
        attempts: 0,
        triedUserIds: new Set<string>(),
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
      if (normalizeTurkishText(trimmed) !== normalizeTurkishText(round.word)) {
        return { type: 'none' };
      }

      clearTimeout(round.timeoutTimer);
      this.activeRounds.delete(params.guildId);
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

    clearTimeout(round.timeoutTimer);
    this.activeRounds.delete(params.guildId);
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
      return { type: 'wrong' };
    }

    clearTimeout(round.timeoutTimer);
    this.activeRounds.delete(params.guildId);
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
      rewardPoints: round.rewardPoints,
      totalVisoPoints,
    };
  }

  dispose(): void {
    for (const round of this.activeRounds.values()) {
      clearTimeout(round.timeoutTimer);
    }
    this.activeRounds.clear();
  }
}
