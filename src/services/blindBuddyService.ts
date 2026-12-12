import type { Client } from 'discord.js';
import { ECONOMY_CONFIG } from '../config/economy.js';
import type { BotRepository } from '../db/repository.js';
import type { BlindBuddyConfig, BlindBuddyPair, BlindBuddyWeekState } from '../db/types.js';
import { buildBlindBuddyCard } from '../utils/communitySocialUi.js';
import { logger } from '../utils/logger.js';
import { getZonedWeekContext } from '../utils/time.js';
import { v2Payload } from '../utils/ui.js';
import { resolveDisplayNames } from '../utils/userNames.js';
import type { EngagementService } from './engagementService.js';

export interface BlindBuddyMission {
  key: string;
  text: string;
}

export const BLIND_BUDDY_MISSIONS: readonly BlindBuddyMission[] = [
  { key: 'voice_15', text: '🎙️ Aynı ses odasında birlikte en az 15 dakika takılın!' },
  { key: 'common_3', text: '🔍 Birbirinizde 3 ortak özellik bulup sohbete yazın!' },
  { key: 'song_swap', text: '🎧 Birbirinize favori 1 şarkı önerin ve 10 üzerinden puanlayın!' },
  { key: 'rep_exchange', text: '⭐ Birbirinize sohbetten yanıt veya +1 Rep verin!' },
  { key: 'game_match', text: '🎮 Birlikte 1 el oyun atın veya etkinlik kanalında takım olun!' },
  {
    key: 'icebreaker',
    text: '💬 Birbirinize 3 ilginç soru sorun (favori film, oyun, gece atıştırmalığı)!',
  },
  { key: 'meme_swap', text: '😂 Sohbette birbirinize en komik meme/fotoğrafı atın!' },
  { key: 'intro', text: '✨ Birbiriniz hakkında sohbete 1 cümlelik esprili tanıtım yazın!' },
];

export function buildDefaultBlindBuddyConfig(
  guildId: string,
  timestamp = Date.now(),
): BlindBuddyConfig {
  return {
    guildId,
    enabled: true,
    channelId: null,
    rewardPoints: ECONOMY_CONFIG.blindBuddy.defaultRewardPoints,
    pairWeekday: ECONOMY_CONFIG.blindBuddy.defaultPairWeekday,
    pairHour: ECONOMY_CONFIG.blindBuddy.defaultPairHour,
    lastPairedWeek: null,
    updatedAt: timestamp,
  };
}

export type BlindBuddySignupOutcome =
  | { status: 'joined'; waitingCount: number; autoPaired?: BlindBuddyPair }
  | { status: 'left'; waitingCount: number }
  | { status: 'already_paired'; pair: BlindBuddyPair };

export type BlindBuddyConfirmOutcome =
  | { ok: false; message: string }
  | {
      ok: true;
      completed: boolean;
      pair: BlindBuddyPair;
      rewardPoints: number;
      remainingConfirmations: number;
    };

const CHECK_INTERVAL_MS = 5 * 60 * 1000;

export class BlindBuddyService {
  private readonly repo: BotRepository;
  private readonly engagement: EngagementService;
  private readonly timeZone: string;
  private readonly now: () => number;
  private readonly random: () => number;
  private checkTimer: ReturnType<typeof setInterval> | null = null;
  private client: Client | null = null;
  private checkInFlight = false;

  constructor(
    repo: BotRepository,
    engagement: EngagementService,
    options?: { timeZone?: string; now?: () => number; random?: () => number },
  ) {
    this.repo = repo;
    this.engagement = engagement;
    this.timeZone = options?.timeZone ?? 'Europe/Istanbul';
    this.now = options?.now ?? (() => Date.now());
    this.random = options?.random ?? (() => Math.random());
  }

  getCurrentWeekKey(): string {
    return getZonedWeekContext(this.now(), this.timeZone).weekKey;
  }

  start(client: Client): void {
    this.client = client;
    if (this.checkTimer) return;

    this.checkTimer = setInterval(() => {
      void this.checkAndPairDueGuilds();
    }, CHECK_INTERVAL_MS);
    this.checkTimer.unref();

    void this.checkAndPairDueGuilds();
  }

  async getConfig(guildId: string): Promise<BlindBuddyConfig> {
    const existing = await this.repo.getBlindBuddyConfig(guildId);
    if (!existing) return buildDefaultBlindBuddyConfig(guildId, this.now());
    return existing;
  }

  async updateConfig(
    guildId: string,
    patch: Partial<Omit<BlindBuddyConfig, 'guildId' | 'updatedAt'>>,
  ): Promise<BlindBuddyConfig> {
    const current = await this.getConfig(guildId);
    const next: BlindBuddyConfig = {
      ...current,
      ...patch,
      guildId,
      updatedAt: this.now(),
    };
    await this.repo.upsertBlindBuddyConfig(next);
    return next;
  }

  async getWeekState(
    guildId: string,
    weekKey = this.getCurrentWeekKey(),
  ): Promise<BlindBuddyWeekState> {
    const existing = await this.repo.getBlindBuddyWeek(guildId, weekKey);
    if (existing) return existing;
    return {
      guildId,
      weekKey,
      signupUserIds: [],
      pairs: [],
      updatedAt: this.now(),
    };
  }

  private pickMission(): BlindBuddyMission {
    const idx = Math.floor(this.random() * BLIND_BUDDY_MISSIONS.length);
    return BLIND_BUDDY_MISSIONS[idx] ?? BLIND_BUDDY_MISSIONS[0]!;
  }

  private shuffle<T>(items: readonly T[]): T[] {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(this.random() * (i + 1));
      const tmp = arr[i]!;
      arr[i] = arr[j]!;
      arr[j] = tmp;
    }
    return arr;
  }

  async toggleSignup(
    guildId: string,
    userId: string,
    weekKey = this.getCurrentWeekKey(),
  ): Promise<BlindBuddySignupOutcome> {
    const state = await this.getWeekState(guildId, weekKey);
    const existingPair = state.pairs.find((p) => p.memberIds.includes(userId));
    if (existingPair) {
      return { status: 'already_paired', pair: existingPair };
    }

    if (state.signupUserIds.includes(userId)) {
      const nextSignups = state.signupUserIds.filter((id) => id !== userId);
      await this.repo.upsertBlindBuddyWeek({
        ...state,
        signupUserIds: nextSignups,
        updatedAt: this.now(),
      });
      return { status: 'left', waitingCount: nextSignups.length };
    }

    const nextSignups = [...state.signupUserIds, userId];
    const config = await this.getConfig(guildId);

    // If this week's pairing already occurred and 2 latecomers are waiting, pair them right away!
    if (config.lastPairedWeek === weekKey && nextSignups.length >= 2) {
      const memberIds = nextSignups.slice(0, 2);
      const remaining = nextSignups.slice(2);
      const mission = this.pickMission();
      const newPair: BlindBuddyPair = {
        id: `pair_${this.now().toString(36)}_${state.pairs.length + 1}`,
        memberIds,
        missionKey: mission.key,
        missionText: mission.text,
        confirmedBy: [],
        completed: false,
        completedAt: null,
      };
      await this.repo.upsertBlindBuddyWeek({
        ...state,
        signupUserIds: remaining,
        pairs: [...state.pairs, newPair],
        updatedAt: this.now(),
      });
      return { status: 'joined', waitingCount: remaining.length, autoPaired: newPair };
    }

    await this.repo.upsertBlindBuddyWeek({
      ...state,
      signupUserIds: nextSignups,
      updatedAt: this.now(),
    });
    return { status: 'joined', waitingCount: nextSignups.length };
  }

  async runPairing(
    guildId: string,
    weekKey = this.getCurrentWeekKey(),
  ): Promise<
    | { ok: true; createdPairs: BlindBuddyPair[]; state: BlindBuddyWeekState }
    | { ok: false; message: string }
  > {
    const state = await this.getWeekState(guildId, weekKey);
    if (state.signupUserIds.length < 2) {
      return {
        ok: false,
        message: `Eşleştirme yapmak için havuzda en az **2 üye** olmalı (şu an \`${state.signupUserIds.length}\`).`,
      };
    }

    const shuffled = this.shuffle(state.signupUserIds);
    const createdPairs: BlindBuddyPair[] = [];
    const nowMs = this.now();

    let idx = 0;
    while (idx < shuffled.length) {
      const remaining = shuffled.length - idx;
      // If 3 left, make a trio so nobody is left alone
      const groupSize = remaining === 3 ? 3 : 2;
      const memberIds = shuffled.slice(idx, idx + groupSize);
      idx += groupSize;

      const mission = this.pickMission();
      createdPairs.push({
        id: `pair_${nowMs.toString(36)}_${state.pairs.length + createdPairs.length + 1}`,
        memberIds,
        missionKey: mission.key,
        missionText: mission.text,
        confirmedBy: [],
        completed: false,
        completedAt: null,
      });
    }

    const nextState: BlindBuddyWeekState = {
      ...state,
      signupUserIds: [],
      pairs: [...state.pairs, ...createdPairs],
      updatedAt: nowMs,
    };
    await this.repo.upsertBlindBuddyWeek(nextState);
    await this.updateConfig(guildId, { lastPairedWeek: weekKey });

    return { ok: true, createdPairs, state: nextState };
  }

  async confirmMission(
    guildId: string,
    userId: string,
    weekKey = this.getCurrentWeekKey(),
  ): Promise<BlindBuddyConfirmOutcome> {
    const [config, state] = await Promise.all([
      this.getConfig(guildId),
      this.getWeekState(guildId, weekKey),
    ]);

    const pairIdx = state.pairs.findIndex((p) => p.memberIds.includes(userId));
    if (pairIdx === -1) {
      return {
        ok: false,
        message:
          'Bu hafta aktif bir eşleşmen bulunmuyor. Önce **🎲 Beni Eşleştir** ile havuza katıl!',
      };
    }

    const pair = state.pairs[pairIdx]!;
    if (pair.completed) {
      return {
        ok: false,
        message: 'Bu haftaki eşleşme göreviniz zaten tamamlandı ve ödülleriniz dağıtıldı!',
      };
    }

    if (pair.confirmedBy.includes(userId)) {
      const waiting = pair.memberIds.length - pair.confirmedBy.length;
      return {
        ok: false,
        message: `Onayın zaten alındı! Görevin tamamlanması için eşinden onay bekleniyor (${waiting} kişi kaldı).`,
      };
    }

    const nextConfirmed = [...pair.confirmedBy, userId];
    const isCompleted = nextConfirmed.length >= pair.memberIds.length;
    const nowMs = this.now();

    const updatedPair: BlindBuddyPair = {
      ...pair,
      confirmedBy: nextConfirmed,
      completed: isCompleted,
      completedAt: isCompleted ? nowMs : null,
    };

    const nextPairs = [...state.pairs];
    nextPairs[pairIdx] = updatedPair;

    await this.repo.upsertBlindBuddyWeek({
      ...state,
      pairs: nextPairs,
      updatedAt: nowMs,
    });

    const rewardPoints = Math.max(0, config.rewardPoints);
    if (isCompleted && rewardPoints > 0) {
      for (const memberId of updatedPair.memberIds) {
        await this.engagement.awardBonusPoints(guildId, memberId, rewardPoints, 'blind_buddy');
      }
    }

    return {
      ok: true,
      completed: isCompleted,
      pair: updatedPair,
      rewardPoints,
      remainingConfirmations: Math.max(0, updatedPair.memberIds.length - nextConfirmed.length),
    };
  }

  async postBuddyBoard(
    client: Client,
    guildId: string,
    options?: { forceChannelId?: string; weekKey?: string },
  ): Promise<{ ok: boolean; message: string }> {
    const [config, guildSettings] = await Promise.all([
      this.getConfig(guildId),
      this.engagement.getGuildSettings(guildId),
    ]);
    const channelId =
      options?.forceChannelId ?? config.channelId ?? guildSettings.mainChatChannelId;
    if (!channelId) {
      return {
        ok: false,
        message: 'Eşleşme kanalı ayarlanmamış (`/eslesme-ayar ayarla kanal:...`).',
      };
    }

    const channel = await client.channels.fetch(channelId).catch(() => null);
    if (!channel || !channel.isTextBased() || !('send' in channel)) {
      return {
        ok: false,
        message: `<#${channelId}> kanalına erişilemiyor veya metin kanalı değil.`,
      };
    }

    const weekKey = options?.weekKey ?? this.getCurrentWeekKey();
    const state = await this.getWeekState(guildId, weekKey);
    const guild = client.guilds?.cache?.get(guildId) ?? null;
    const allIds = [...state.signupUserIds, ...state.pairs.flatMap((p) => p.memberIds)];
    const displayNames = await resolveDisplayNames(client, guild, allIds);
    const card = buildBlindBuddyCard({ config, state, displayNames });

    try {
      await channel.send(v2Payload(card));
      return { ok: true, message: `<#${channelId}> kanalına Haftalık Eşleşme kartı gönderildi!` };
    } catch (err) {
      logger.warn({ err, guildId, channelId }, 'Failed sending Blind Buddy board');
      return { ok: false, message: `<#${channelId}> kanalına mesaj gönderilemedi.` };
    }
  }

  async checkAndPairDueGuilds(): Promise<void> {
    if (!this.client || !this.client.isReady() || this.checkInFlight) return;
    this.checkInFlight = true;

    try {
      const ctx = getZonedWeekContext(this.now(), this.timeZone);
      for (const guild of this.client.guilds.cache.values()) {
        const config = await this.getConfig(guild.id);
        if (!config.enabled || !config.channelId) continue;
        if (config.lastPairedWeek === ctx.weekKey) continue;
        if (ctx.weekday !== config.pairWeekday || ctx.hour < config.pairHour) continue;

        const state = await this.getWeekState(guild.id, ctx.weekKey);
        if (state.signupUserIds.length >= 2) {
          await this.runPairing(guild.id, ctx.weekKey);
          await this.postBuddyBoard(this.client, guild.id, { weekKey: ctx.weekKey });
        }
      }
    } catch (err) {
      logger.warn({ err }, 'Blind Buddy scheduler check failed');
    } finally {
      this.checkInFlight = false;
    }
  }

  dispose(): void {
    if (this.checkTimer) {
      clearInterval(this.checkTimer);
      this.checkTimer = null;
    }
  }
}
