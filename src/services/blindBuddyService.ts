import type { Client } from 'discord.js';
import { ECONOMY_CONFIG } from '../config/economy.js';
import type { BotRepository } from '../db/repository.js';
import type { BlindBuddyConfig, BlindBuddyPair, BlindBuddyWeekState } from '../db/types.js';
import { buildBlindBuddyCard } from '../utils/communitySocialUi.js';
import { logger } from '../utils/logger.js';
import { formatDurationTr, getZonedWeekContext } from '../utils/time.js';
import { buildInfoCard, buildProgressBar, UI_COLORS, v2Payload } from '../utils/ui.js';
import { resolveDisplayNames } from '../utils/userNames.js';
import type { EngagementService } from './engagementService.js';

export type BlindBuddyMissionKey =
  | 'voice_together_180'
  | 'stream_together_90'
  | 'camera_or_stream_60'
  | 'chat_reply_75'
  | 'mutual_rep_4';

export interface BlindBuddyMission {
  key: BlindBuddyMissionKey;
  text: string;
  target: number;
  unit: string;
}

export const BLIND_BUDDY_MISSIONS: readonly BlindBuddyMission[] = [
  {
    key: 'voice_together_180',
    text: '🎙️ Aynı ses odasında (kulaklık açık) birlikte toplam 3 saat (180 dk) vakit geçirin!',
    target: 180,
    unit: 'dk',
  },
  {
    key: 'stream_together_90',
    text: '📺 Aynı ses odasında birbirinize ekran yayını (Go Live) açıp toplam 90 dakika takılın!',
    target: 90,
    unit: 'dk',
  },
  {
    key: 'camera_or_stream_60',
    text: '🎥 Aynı ses odasında kamera veya ekran yayını açık şekilde toplam 60 dakika sohbet edin!',
    target: 60,
    unit: 'dk',
  },
  {
    key: 'chat_reply_75',
    text: '💬 Sohbette birbirinizin mesajlarına toplam 75 kez yanıt (Reply) verin!',
    target: 75,
    unit: 'yanıt',
  },
  {
    key: 'mutual_rep_4',
    text: '⭐ Hafta boyunca farklı günlerde birbirinize toplam 4 kez Rep verin!',
    target: 4,
    unit: 'Rep',
  },
];

export interface ActiveVoiceParticipant {
  userId: string;
  streaming: boolean;
  selfVideo: boolean;
}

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

const CHECK_INTERVAL_MS = 5 * 60 * 1000;
const REPLY_COOLDOWN_MS = 10_000;

function normalizePair(
  pair: Partial<BlindBuddyPair> & { id: string; memberIds: string[] },
): BlindBuddyPair {
  const fallbackMission = BLIND_BUDDY_MISSIONS[0]!;
  const matchedMission = BLIND_BUDDY_MISSIONS.find((m) => m.key === pair.missionKey);
  return {
    id: pair.id,
    memberIds: Array.isArray(pair.memberIds) ? pair.memberIds : [],
    missionKey: pair.missionKey ?? fallbackMission.key,
    missionText: pair.missionText ?? fallbackMission.text,
    progress: typeof pair.progress === 'number' ? pair.progress : 0,
    target:
      typeof pair.target === 'number' && pair.target > 0
        ? pair.target
        : (matchedMission?.target ?? 1),
    unit:
      typeof pair.unit === 'string' && pair.unit.length > 0
        ? pair.unit
        : (matchedMission?.unit ?? 'adım'),
    completed: Boolean(pair.completed),
    completedAt: typeof pair.completedAt === 'number' ? pair.completedAt : null,
  };
}

export class BlindBuddyService {
  private readonly repo: BotRepository;
  private readonly engagement: EngagementService;
  private readonly timeZone: string;
  private readonly now: () => number;
  private readonly random: () => number;
  private readonly replyCooldowns = new Map<string, number>();
  private readonly nudgeCooldowns = new Map<string, number>();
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
    if (existing) {
      return {
        ...existing,
        pairs: existing.pairs.map((p) => normalizePair(p)),
      };
    }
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

  private createPairRecord(memberIds: string[], index: number, nowMs: number): BlindBuddyPair {
    const mission = this.pickMission();
    return {
      id: `pair_${nowMs.toString(36)}_${index}`,
      memberIds,
      missionKey: mission.key,
      missionText: mission.text,
      progress: 0,
      target: mission.target,
      unit: mission.unit,
      completed: false,
      completedAt: null,
    };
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
      const nowMs = this.now();
      const newPair = this.createPairRecord(memberIds, state.pairs.length + 1, nowMs);
      await this.repo.upsertBlindBuddyWeek({
        ...state,
        signupUserIds: remaining,
        pairs: [...state.pairs, newPair],
        updatedAt: nowMs,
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
      const groupSize = remaining === 3 ? 3 : 2;
      const memberIds = shuffled.slice(idx, idx + groupSize);
      idx += groupSize;

      createdPairs.push(
        this.createPairRecord(memberIds, state.pairs.length + createdPairs.length + 1, nowMs),
      );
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

  private async advancePairProgress(params: {
    client?: Client | null;
    guildId: string;
    pairId: string;
    delta: number;
    weekKey?: string;
  }): Promise<{ completedNow: boolean; pair: BlindBuddyPair | null; rewardPoints: number }> {
    const weekKey = params.weekKey ?? this.getCurrentWeekKey();
    const [config, state] = await Promise.all([
      this.getConfig(params.guildId),
      this.getWeekState(params.guildId, weekKey),
    ]);

    const idx = state.pairs.findIndex((p) => p.id === params.pairId);
    if (idx === -1) return { completedNow: false, pair: null, rewardPoints: 0 };

    const pair = state.pairs[idx]!;
    if (pair.completed || params.delta <= 0) {
      return { completedNow: false, pair, rewardPoints: 0 };
    }

    const nextProgress = Math.min(pair.target, pair.progress + params.delta);
    const completedNow = nextProgress >= pair.target;
    const nowMs = this.now();

    const updatedPair: BlindBuddyPair = {
      ...pair,
      progress: nextProgress,
      completed: completedNow,
      completedAt: completedNow ? nowMs : null,
    };

    const nextPairs = [...state.pairs];
    nextPairs[idx] = updatedPair;

    await this.repo.upsertBlindBuddyWeek({
      ...state,
      pairs: nextPairs,
      updatedAt: nowMs,
    });

    const rewardPoints = Math.max(0, config.rewardPoints);
    if (completedNow && rewardPoints > 0) {
      for (const memberId of updatedPair.memberIds) {
        await this.engagement.awardBonusPoints(
          params.guildId,
          memberId,
          rewardPoints,
          'blind_buddy',
        );
      }
      await this.announceMissionCompletion(
        params.client ?? this.client,
        params.guildId,
        config,
        updatedPair,
        rewardPoints,
      );
    }

    return { completedNow, pair: updatedPair, rewardPoints };
  }

  private async announceMissionCompletion(
    client: Client | null,
    guildId: string,
    config: BlindBuddyConfig,
    pair: BlindBuddyPair,
    rewardPoints: number,
  ): Promise<void> {
    if (!client) return;
    const guildSettings = await this.engagement.getGuildSettings(guildId);
    const channelId = config.channelId ?? guildSettings.mainChatChannelId;
    if (!channelId) return;

    const channel = await client.channels.fetch(channelId).catch(() => null);
    if (!channel || !channel.isTextBased() || !('send' in channel)) return;

    const guild = client.guilds?.cache?.get(guildId) ?? null;
    const displayNames = await resolveDisplayNames(client, guild, pair.memberIds);
    const namesText = pair.memberIds
      .map((id) => `**${displayNames[id] ?? `Üye (${id.slice(-4)})`}**`)
      .join(' & ');

    const card = buildInfoCard({
      title: '🎉 Haftalık Eşleşme Görevi Otomatik Doğrulandı!',
      description: [
        `${namesText} haftalık ortak görevlerini başarıyla tamamladı!`,
        `> 🎯 **Görev:** ${pair.missionText}`,
        `> 💎 **Ödül:** Kişi başı **+${rewardPoints} ${ECONOMY_CONFIG.currencyName}** otomatik tanımlandı!`,
      ].join('\n'),
      color: UI_COLORS.emerald,
      footer: 'Bot tarafından gerçek aktivite ile doğrulandı • /eslesme',
    });

    await channel.send(v2Payload(card)).catch((err: unknown) => {
      logger.debug({ err, guildId, channelId }, 'Could not announce Blind Buddy completion');
    });
  }

  /**
   * Called every 1 minute by VoiceActivityService for each voice channel with eligible (non-AFK, non-deafened) members.
   * Automatically verifies voice-together, screen-share (Go Live), and camera/stream missions.
   */
  async handleVoiceChannelTick(
    guildId: string,
    activeParticipants: ActiveVoiceParticipant[],
    minutes = 1,
    client?: Client | null,
  ): Promise<number> {
    if (activeParticipants.length < 2 || minutes <= 0) return 0;

    const weekKey = this.getCurrentWeekKey();
    const state = await this.getWeekState(guildId, weekKey);
    if (state.pairs.length === 0) return 0;

    const participantById = new Map(activeParticipants.map((p) => [p.userId, p]));
    let progressedCount = 0;

    for (const pair of state.pairs) {
      if (pair.completed) continue;
      const present = pair.memberIds
        .map((id) => participantById.get(id))
        .filter((p): p is ActiveVoiceParticipant => p !== undefined);

      // Need at least 2 members from the group in the same voice channel
      if (present.length < 2) continue;

      let qualifies = false;
      if (pair.missionKey === 'voice_together_180') {
        qualifies = true;
      } else if (pair.missionKey === 'stream_together_90') {
        qualifies = present.some((p) => p.streaming);
      } else if (pair.missionKey === 'camera_or_stream_60') {
        qualifies = present.some((p) => p.streaming || p.selfVideo);
      }

      if (qualifies) {
        await this.advancePairProgress({
          client: client ?? this.client,
          guildId,
          pairId: pair.id,
          delta: minutes,
          weekKey,
        });
        progressedCount += 1;
      }
    }

    return progressedCount;
  }

  async recordPartnerReply(
    guildId: string,
    fromUserId: string,
    toUserId: string,
    client?: Client | null,
  ): Promise<boolean> {
    if (fromUserId === toUserId) return false;
    const weekKey = this.getCurrentWeekKey();
    const state = await this.getWeekState(guildId, weekKey);
    const pair = state.pairs.find(
      (p) =>
        !p.completed &&
        p.missionKey === 'chat_reply_75' &&
        p.memberIds.includes(fromUserId) &&
        p.memberIds.includes(toUserId),
    );
    if (!pair) return false;

    const nowMs = this.now();
    const cdKey = `${guildId}:${pair.id}`;
    const lastAt = this.replyCooldowns.get(cdKey) ?? 0;
    if (nowMs - lastAt < REPLY_COOLDOWN_MS) return false;
    this.replyCooldowns.set(cdKey, nowMs);

    await this.advancePairProgress({
      client: client ?? this.client,
      guildId,
      pairId: pair.id,
      delta: 1,
      weekKey,
    });
    return true;
  }

  async recordPartnerRep(
    guildId: string,
    fromUserId: string,
    toUserId: string,
    client?: Client | null,
  ): Promise<boolean> {
    if (fromUserId === toUserId) return false;
    const weekKey = this.getCurrentWeekKey();
    const state = await this.getWeekState(guildId, weekKey);
    const pair = state.pairs.find(
      (p) =>
        !p.completed &&
        p.missionKey === 'mutual_rep_4' &&
        p.memberIds.includes(fromUserId) &&
        p.memberIds.includes(toUserId),
    );
    if (!pair) return false;

    await this.advancePairProgress({
      client: client ?? this.client,
      guildId,
      pairId: pair.id,
      delta: 1,
      weekKey,
    });
    return true;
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

  async nudgePartner(params: {
    client: Client;
    guildId: string;
    userId: string;
    userDisplayName: string;
    weekKey?: string;
    fallbackChannelId?: string | null;
  }): Promise<{ ok: boolean; message: string }> {
    const weekKey = params.weekKey ?? this.getCurrentWeekKey();
    const [config, state, settings] = await Promise.all([
      this.getConfig(params.guildId),
      this.getWeekState(params.guildId, weekKey),
      this.engagement.getGuildSettings(params.guildId),
    ]);

    const pair = state.pairs.find((p) => p.memberIds.includes(params.userId));
    if (!pair) {
      return { ok: false, message: 'Bu hafta aktif bir eşleşmen bulunmuyor.' };
    }
    if (pair.completed) {
      return { ok: false, message: 'Ortak görevinizi zaten tamamladınız! 🎉' };
    }

    const cooldownMs = 24 * 60 * 60 * 1000;
    const key = `${params.guildId}:${params.userId}`;
    const last = this.nudgeCooldowns.get(key) ?? 0;
    const nowMs = this.now();
    if (nowMs - last < cooldownMs) {
      return {
        ok: false,
        message: `Eşini günde en fazla 1 kez dürtebilirsin! Tekrar selam göndermek için **${formatDurationTr(cooldownMs - (nowMs - last))}** bekle.`,
      };
    }

    const channelId = config.channelId ?? params.fallbackChannelId ?? settings.mainChatChannelId;
    if (!channelId) {
      return { ok: false, message: 'Selam göndermek için uygun bir metin kanalı bulunamadı.' };
    }

    const channel = await params.client.channels.fetch(channelId).catch(() => null);
    if (!channel || !channel.isTextBased() || !('send' in channel)) {
      return { ok: false, message: 'Eşleşme kanalına mesaj gönderilemedi.' };
    }

    const partnerIds = pair.memberIds.filter((id) => id !== params.userId);
    const partnerMentions = partnerIds.map((id) => `<@${id}>`).join(' & ');
    const bar = buildProgressBar(pair.progress, Math.max(1, pair.target), 8);

    const card = buildInfoCard({
      title: '👋 Eşinden Selam Var!',
      description: [
        `${partnerMentions}, **${params.userDisplayName}** bu haftaki ortak göreviniz için seni bekliyor!`,
        `> 🎯 **Görev:** ${pair.missionText}`,
        `> 📊 **İlerleme:** ${bar} \`${pair.progress}/${pair.target} ${pair.unit}\``,
      ].join('\n'),
      color: UI_COLORS.cyan,
      footer: 'Haftalık Rastgele Eşleşme • Görev tamamlanınca ödüller otomatik verilir.',
    });

    try {
      await channel.send({
        ...v2Payload(card, false, { allowNotifications: true }),
        allowedMentions: { parse: [], users: partnerIds },
      });
      this.nudgeCooldowns.set(key, nowMs);
      return {
        ok: true,
        message: `👋 <#${channelId}> kanalında eşine nazik bir hatırlatma gönderildi!`,
      };
    } catch (err) {
      logger.warn({ err, guildId: params.guildId, channelId }, 'Failed sending buddy nudge');
      return { ok: false, message: 'Hatırlatma gönderilirken bir hata oluştu.' };
    }
  }

  dispose(): void {
    if (this.checkTimer) {
      clearInterval(this.checkTimer);
      this.checkTimer = null;
    }
    this.replyCooldowns.clear();
    this.nudgeCooldowns.clear();
  }
}
