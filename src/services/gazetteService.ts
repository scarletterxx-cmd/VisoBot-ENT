import type { Client, VoiceState } from 'discord.js';
import type { VisoClient } from '../client/VisoClient.js';
import { ECONOMY_CONFIG } from '../config/economy.js';
import type { BotRepository } from '../db/repository.js';
import type {
  GazetteArchivedEdition,
  GazetteCategoryKey,
  GazetteCategoryOverride,
  GazetteConfig,
  GazetteCustomStory,
  GazettePairMetrics,
  GazetteTone,
  GazetteUserMetrics,
} from '../db/types.js';
import { dispatchAuditLog } from '../utils/auditLog.js';
import { buildGazetteEditionCard } from '../utils/gazetteUi.js';
import { logger } from '../utils/logger.js';
import { formatMinutesTr, getZonedWeekContext } from '../utils/time.js';
import { UI_COLORS, v2Payload } from '../utils/ui.js';
import { resolveDisplayNames } from '../utils/userNames.js';
import type { EngagementService } from './engagementService.js';
import { isEligibleVoiceState } from './voiceActivityService.js';

export const ALL_GAZETTE_CATEGORIES: readonly GazetteCategoryKey[] = [
  'night_owl',
  'voice_marathon',
  'best_duo',
  'silent_killer',
  'chatterbox',
  'star_magnet',
  'emoji_king',
];

export const GAZETTE_WEEKDAY_LABELS: readonly string[] = [
  'Pazar',
  'Pazartesi',
  'Salı',
  'Çarşamba',
  'Perşembe',
  'Cuma',
  'Cumartesi',
];

export const GAZETTE_TONE_LABELS: Record<GazetteTone, { emoji: string; label: string }> = {
  magazin: { emoji: '🗞️', label: 'Magazin & Dedikodu' },
  resmi: { emoji: '🏛️', label: 'Resmi Haber Ajansı' },
  kaos: { emoji: '🔥', label: 'Kaos & Mizah' },
};

export interface GazetteCategoryMeta {
  key: GazetteCategoryKey;
  defaultEmoji: string;
  defaultTitle: string;
  description: string;
  templates: Record<GazetteTone, string>;
}

export const GAZETTE_CATEGORY_META: Record<GazetteCategoryKey, GazetteCategoryMeta> = {
  night_owl: {
    key: 'night_owl',
    defaultEmoji: '🌙',
    defaultTitle: 'Gece Kuşu',
    description: '02:00–06:00 saatleri arasında en aktif olan üye',
    templates: {
      magazin:
        'Gece 02:00–06:00 arası uyku nedir bilmeyen {user} objektiflere yakalandı! ({value})',
      resmi: '02:00–06:00 gece diliminde en yüksek aktiviteyi {user} kaydetti. ({value})',
      kaos: 'Yatakla arası bozuk olan {user}, sabaha karşı sunucunun nöbetini tek başına tuttu! ({value})',
    },
  },
  voice_marathon: {
    key: 'voice_marathon',
    defaultEmoji: '🎙️',
    defaultTitle: 'Loca Müdavimi',
    description: 'Tek seferde kesintisiz en uzun süre seste kalan üye',
    templates: {
      magazin: '{user} ses kanalına bir girdi, çıkışı unuttu — tam **{value}** kesintisiz yayın!',
      resmi:
        'Haftanın tek oturumdaki en uzun ses katılımı **{value}** ile {user} adına kaydedildi.',
      kaos: 'Mikrofonu eriten {user} sesten çıkmayı reddederek **{value}** rekor kırdı!',
    },
  },
  best_duo: {
    key: 'best_duo',
    defaultEmoji: '🤝',
    defaultTitle: 'Haftanın Kankaları',
    description: 'Birbirine en çok yanıt ve Rep atan ikili',
    templates: {
      magazin:
        'Bu hafta birbirinden ayrılmayan {user} & {user2} ikilisi magazin gündeminde! ({value})',
      resmi:
        'Haftanın en yüksek karşılıklı etkileşim skoru {user} ve {user2} arasında ölçüldü. ({value})',
      kaos: 'Özelden konuşmayı unutup sohbeti ele geçiren {user} & {user2} haftanın kankaları seçildi! ({value})',
    },
  },
  silent_killer: {
    key: 'silent_killer',
    defaultEmoji: '👻',
    defaultTitle: 'Sessiz Katil',
    description: 'Az mesajla en yüksek Starboard/Rep verimini toplayan üye',
    templates: {
      magazin:
        'Az konuştu ama her sözü olay oldu! {user} nokta atışlarıyla dikkat çekti. ({value})',
      resmi: 'Mesaj başına en yüksek Starboard ve Rep oranına {user} ulaştı. ({value})',
      kaos: 'Sohbete girip tek cümleyle ortalığı karıştıran {user} sessizce şovu kapattı! ({value})',
    },
  },
  chatterbox: {
    key: 'chatterbox',
    defaultEmoji: '🗣️',
    defaultTitle: 'Çene Düşüğü',
    description: 'En uzun ortalama mesajı yazan (en az 15 mesaj)',
    templates: {
      magazin: 'Roman yazar gibi mesaj atan {user} bu hafta klavyenin hakkını verdi! ({value})',
      resmi: 'En yüksek ortalama mesaj uzunluğu {user} tarafından elde edildi. ({value})',
      kaos: 'Tek mesajda tez savunması yazan {user} okuma bayramı ilan ettirdi! ({value})',
    },
  },
  star_magnet: {
    key: 'star_magnet',
    defaultEmoji: '⭐',
    defaultTitle: 'Starboard Yıldızı',
    description: 'Bu hafta Starboard panosuna en çok çıkan üye',
    templates: {
      magazin:
        'Sözleri altın harflerle Starboard panosuna kazınan {user} haftanın fenomeni! ({value})',
      resmi: 'Hafta boyunca Starboard arşivine en çok giren üye {user} oldu. ({value})',
      kaos: 'Ne yazsa yıldız yağan {user} Starboard kanalını kendi günlüğüne çevirdi! ({value})',
    },
  },
  emoji_king: {
    key: 'emoji_king',
    defaultEmoji: '🔥',
    defaultTitle: 'Sohbetin Ateşi',
    description: 'En çok yanıt alan ve tepki dağıtarak enerjiyi yüksek tutan üye',
    templates: {
      magazin:
        'Sohbetin nabzını tutan {user} her köşede tepki ve yanıt fırtınası estirdi! ({value})',
      resmi: 'Alınan yanıt ve verilen tepki toplamında {user} haftanın lideri oldu. ({value})',
      kaos: 'Her mesaja tepki basıp herkesi sohbete çeken {user} sunucunun resmi enerji içeceği! ({value})',
    },
  },
};

export interface GazetteAwardEntry {
  category: GazetteCategoryKey;
  emoji: string;
  title: string;
  primaryUserId: string;
  secondaryUserId?: string;
  valueText: string;
  headline: string;
}

export interface GazetteServerSummary {
  totalMessages: number;
  totalNightMessages: number;
  totalReps: number;
  totalStarboards: number;
  activeMembers: number;
  longestSessionMinutes: number;
}

export interface GazetteEdition {
  guildId: string;
  weekKey: string;
  issueNumber: number;
  config: GazetteConfig;
  awards: GazetteAwardEntry[];
  summary: GazetteServerSummary;
  customStories: GazetteCustomStory[];
}

export interface GazettePersonalReport {
  weekKey: string;
  metrics: GazetteUserMetrics | null;
  topBuddy: { userId: string; score: number; replyCount: number; repCount: number } | null;
  leadingCategories: Array<{ category: GazetteCategoryKey; emoji: string; title: string }>;
}

export interface PublishGazetteResult {
  ok: boolean;
  message: string;
  weekKey?: string;
  channelId?: string;
  issueNumber?: number;
  rewardedUserIds?: string[];
}

export function buildDefaultGazetteConfig(guildId: string, timestamp = Date.now()): GazetteConfig {
  return {
    guildId,
    enabled: true,
    channelId: null,
    mentionRoleId: null,
    paperName: ECONOMY_CONFIG.gazette.defaultPaperName,
    subtitle: ECONOMY_CONFIG.gazette.defaultSubtitle,
    accentColorHex: ECONOMY_CONFIG.gazette.defaultAccentColorHex,
    tone: 'magazin',
    bannerUrl: null,
    footerText: null,
    publishWeekday: ECONOMY_CONFIG.gazette.defaultPublishWeekday,
    publishHour: ECONOMY_CONFIG.gazette.defaultPublishHour,
    rewardPoints: ECONOMY_CONFIG.gazette.defaultRewardPoints,
    mentionWinners: false,
    showServerStats: true,
    enabledCategories: [...ALL_GAZETTE_CATEGORIES],
    categoryOverrides: {},
    customStories: [],
    issueNumber: 0,
    lastPublishedWeek: null,
    updatedAt: timestamp,
  };
}

export function canonicalPair(userId1: string, userId2: string): [string, string] {
  return userId1 < userId2 ? [userId1, userId2] : [userId2, userId1];
}

function renderTemplate(
  template: string,
  params: { userId: string; userId2?: string; valueText: string },
): string {
  return template
    .replaceAll('{user}', `<@${params.userId}>`)
    .replaceAll('{user2}', params.userId2 ? `<@${params.userId2}>` : '')
    .replaceAll('{value}', params.valueText);
}

const CHECK_INTERVAL_MS = 5 * 60 * 1000;

export class GazetteService {
  private readonly repo: BotRepository;
  private readonly engagement: EngagementService;
  private readonly timeZone: string;
  private readonly now: () => number;
  private readonly activeVoiceSessions = new Map<
    string,
    { startedAtMs: number; weekKey: string }
  >();
  private checkTimer: ReturnType<typeof setInterval> | null = null;
  private client: Client | null = null;
  private checkInFlight = false;

  constructor(
    repo: BotRepository,
    engagement: EngagementService,
    options?: { timeZone?: string; now?: () => number },
  ) {
    this.repo = repo;
    this.engagement = engagement;
    this.timeZone = options?.timeZone ?? 'Europe/Istanbul';
    this.now = options?.now ?? (() => Date.now());
  }

  getCurrentWeekKey(): string {
    return getZonedWeekContext(this.now(), this.timeZone).weekKey;
  }

  private isNightHour(timestampMs: number): boolean {
    const { hour } = getZonedWeekContext(timestampMs, this.timeZone);
    return (
      hour >= ECONOMY_CONFIG.gazette.nightStartHour && hour < ECONOMY_CONFIG.gazette.nightEndHour
    );
  }

  start(client: Client): void {
    this.client = client;
    if (this.checkTimer) return;

    this.checkTimer = setInterval(() => {
      void this.checkAndPublishDueGuilds();
    }, CHECK_INTERVAL_MS);
    this.checkTimer.unref();

    void this.checkAndPublishDueGuilds();
  }

  async getConfig(guildId: string): Promise<GazetteConfig> {
    const existing = await this.repo.getGazetteConfig(guildId);
    if (!existing) {
      return buildDefaultGazetteConfig(guildId, this.now());
    }
    const defaults = buildDefaultGazetteConfig(guildId, this.now());
    return {
      ...defaults,
      ...existing,
      enabledCategories:
        existing.enabledCategories.length > 0
          ? existing.enabledCategories
          : defaults.enabledCategories,
      categoryOverrides: existing.categoryOverrides ?? {},
      customStories: existing.customStories ?? [],
    };
  }

  async updateConfig(
    guildId: string,
    patch: Partial<Omit<GazetteConfig, 'guildId' | 'updatedAt'>>,
  ): Promise<GazetteConfig> {
    const current = await this.getConfig(guildId);
    const next: GazetteConfig = {
      ...current,
      ...patch,
      guildId,
      updatedAt: this.now(),
    };
    await this.repo.upsertGazetteConfig(next);
    return next;
  }

  async toggleCategory(
    guildId: string,
    category: GazetteCategoryKey,
  ): Promise<{ config: GazetteConfig; enabled: boolean }> {
    const current = await this.getConfig(guildId);
    const exists = current.enabledCategories.includes(category);
    const nextCategories = exists
      ? current.enabledCategories.filter((c) => c !== category)
      : ALL_GAZETTE_CATEGORIES.filter(
          (c) => c === category || current.enabledCategories.includes(c),
        );

    const updated = await this.updateConfig(guildId, { enabledCategories: nextCategories });
    return { config: updated, enabled: !exists };
  }

  async setCategoryOverride(
    guildId: string,
    category: GazetteCategoryKey,
    override: GazetteCategoryOverride | null,
  ): Promise<GazetteConfig> {
    const current = await this.getConfig(guildId);
    const nextOverrides: Partial<Record<GazetteCategoryKey, GazetteCategoryOverride>> = {
      ...current.categoryOverrides,
    };

    if (override === null) {
      delete nextOverrides[category];
    } else {
      const merged: GazetteCategoryOverride = {
        ...nextOverrides[category],
        ...override,
      };
      nextOverrides[category] = merged;
    }

    return this.updateConfig(guildId, { categoryOverrides: nextOverrides });
  }

  async addCustomStory(
    guildId: string,
    params: { title: string; body: string; authorId: string },
  ): Promise<{ ok: true; config: GazetteConfig } | { ok: false; message: string }> {
    const current = await this.getConfig(guildId);
    if (current.customStories.length >= ECONOMY_CONFIG.gazette.maxCustomStories) {
      return {
        ok: false,
        message: `Bir sayıda en fazla **${ECONOMY_CONFIG.gazette.maxCustomStories}** özel editör haberi bulunabilir. Önce \`/gazete-ayar haber-temizle\` kullanabilirsin.`,
      };
    }

    const story: GazetteCustomStory = {
      id: `story_${this.now().toString(36)}`,
      title: params.title.trim().slice(0, 80),
      body: params.body.trim().slice(0, 280),
      authorId: params.authorId,
      createdAt: this.now(),
    };

    const updated = await this.updateConfig(guildId, {
      customStories: [...current.customStories, story],
    });
    return { ok: true, config: updated };
  }

  async clearCustomStories(guildId: string): Promise<GazetteConfig> {
    return this.updateConfig(guildId, { customStories: [] });
  }

  async recordMessage(params: {
    guildId: string;
    userId: string;
    contentLength: number;
    replyToUserId?: string | null;
  }): Promise<void> {
    const timestamp = this.now();
    const weekKey = getZonedWeekContext(timestamp, this.timeZone).weekKey;
    const clampedChars = Math.max(
      0,
      Math.min(Math.floor(params.contentLength), ECONOMY_CONFIG.gazette.maxCharsPerMessage),
    );
    const nightMessagesDelta = this.isNightHour(timestamp) ? 1 : 0;

    await this.repo.incrementGazetteMetrics({
      guildId: params.guildId,
      weekKey,
      userId: params.userId,
      messagesDelta: 1,
      charsDelta: clampedChars,
      nightMessagesDelta,
      timestamp,
    });

    if (params.replyToUserId && params.replyToUserId !== params.userId) {
      const [userA, userB] = canonicalPair(params.userId, params.replyToUserId);
      await Promise.all([
        this.repo.incrementGazetteMetrics({
          guildId: params.guildId,
          weekKey,
          userId: params.replyToUserId,
          repliesReceivedDelta: 1,
          timestamp,
        }),
        this.repo.incrementGazettePair({
          guildId: params.guildId,
          weekKey,
          userA,
          userB,
          replyDelta: 1,
          scoreDelta: 1,
          timestamp,
        }),
      ]);
    }
  }

  async handleVoiceStateUpdate(oldState: VoiceState, newState: VoiceState): Promise<void> {
    const member = newState.member ?? oldState.member;
    if (!member || member.user.bot) return;

    const guild = newState.guild ?? oldState.guild;
    const key = `${guild.id}:${member.id}`;
    const timestamp = this.now();
    const weekKey = getZonedWeekContext(timestamp, this.timeZone).weekKey;

    const wasEligible = isEligibleVoiceState({
      isBot: member.user.bot,
      channelId: oldState.channelId,
      afkChannelId: guild.afkChannelId,
      selfDeaf: oldState.selfDeaf,
      serverDeaf: oldState.serverDeaf,
    });
    const isNowEligible = isEligibleVoiceState({
      isBot: member.user.bot,
      channelId: newState.channelId,
      afkChannelId: guild.afkChannelId,
      selfDeaf: newState.selfDeaf,
      serverDeaf: newState.serverDeaf,
    });

    if (!wasEligible && isNowEligible) {
      this.activeVoiceSessions.set(key, { startedAtMs: timestamp, weekKey });
      return;
    }

    if (wasEligible && !isNowEligible) {
      const session = this.activeVoiceSessions.get(key);
      this.activeVoiceSessions.delete(key);
      if (session) {
        const durationMinutes = Math.floor((timestamp - session.startedAtMs) / 60_000);
        if (durationMinutes > 0) {
          await this.repo.incrementGazetteMetrics({
            guildId: guild.id,
            weekKey: session.weekKey,
            userId: member.id,
            voiceSessionMinutes: durationMinutes,
            timestamp,
          });
        }
      }
    }
  }

  async recordVoiceMinute(guildId: string, userId: string, minutes = 1): Promise<void> {
    if (minutes <= 0) return;
    const timestamp = this.now();
    const weekKey = getZonedWeekContext(timestamp, this.timeZone).weekKey;
    const key = `${guildId}:${userId}`;

    let session = this.activeVoiceSessions.get(key);
    if (!session || session.weekKey !== weekKey) {
      session = { startedAtMs: timestamp - minutes * 60_000, weekKey };
      this.activeVoiceSessions.set(key, session);
    }

    const sessionMinutes = Math.max(
      minutes,
      Math.floor((timestamp - session.startedAtMs) / 60_000),
    );
    const nightVoiceMinutesDelta = this.isNightHour(timestamp) ? minutes : 0;

    await this.repo.incrementGazetteMetrics({
      guildId,
      weekKey,
      userId,
      nightVoiceMinutesDelta,
      voiceSessionMinutes: sessionMinutes,
      timestamp,
    });
  }

  async recordRep(guildId: string, fromUserId: string, toUserId: string): Promise<void> {
    const timestamp = this.now();
    const weekKey = getZonedWeekContext(timestamp, this.timeZone).weekKey;
    const [userA, userB] = canonicalPair(fromUserId, toUserId);

    await Promise.all([
      this.repo.incrementGazetteMetrics({
        guildId,
        weekKey,
        userId: toUserId,
        repDelta: 1,
        timestamp,
      }),
      this.repo.incrementGazettePair({
        guildId,
        weekKey,
        userA,
        userB,
        repDelta: 1,
        scoreDelta: 3,
        timestamp,
      }),
    ]);
  }

  async recordStarboard(guildId: string, authorId: string): Promise<void> {
    const timestamp = this.now();
    const weekKey = getZonedWeekContext(timestamp, this.timeZone).weekKey;

    await this.repo.incrementGazetteMetrics({
      guildId,
      weekKey,
      userId: authorId,
      starboardDelta: 1,
      timestamp,
    });
  }

  async recordReaction(guildId: string, userId: string): Promise<void> {
    const timestamp = this.now();
    const weekKey = getZonedWeekContext(timestamp, this.timeZone).weekKey;

    await this.repo.incrementGazetteMetrics({
      guildId,
      weekKey,
      userId,
      reactionsGivenDelta: 1,
      timestamp,
    });
  }

  private computeAward(
    category: GazetteCategoryKey,
    config: GazetteConfig,
    metrics: GazetteUserMetrics[],
    pairs: GazettePairMetrics[],
  ): GazetteAwardEntry | null {
    const meta = GAZETTE_CATEGORY_META[category];
    const override = config.categoryOverrides[category];
    const emoji = override?.emoji?.trim() || meta.defaultEmoji;
    const title = override?.title?.trim() || meta.defaultTitle;
    const template = override?.template?.trim() || meta.templates[config.tone];

    if (category === 'night_owl') {
      const candidates = metrics
        .map((m) => ({ m, score: m.nightMessages + m.nightVoiceMinutes * 2 }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score);
      const top = candidates[0]?.m;
      if (!top) return null;

      const parts: string[] = [];
      if (top.nightMessages > 0) parts.push(`${top.nightMessages} gece mesajı`);
      if (top.nightVoiceMinutes > 0)
        parts.push(`${formatMinutesTr(top.nightVoiceMinutes)} gece sesi`);
      const valueText = parts.join(' • ');

      return {
        category,
        emoji,
        title,
        primaryUserId: top.userId,
        valueText,
        headline: renderTemplate(template, { userId: top.userId, valueText }),
      };
    }

    if (category === 'voice_marathon') {
      const top = metrics
        .filter((m) => m.longestVoiceSessionMinutes > 0)
        .sort((a, b) => b.longestVoiceSessionMinutes - a.longestVoiceSessionMinutes)[0];
      if (!top) return null;

      const valueText = formatMinutesTr(top.longestVoiceSessionMinutes);
      return {
        category,
        emoji,
        title,
        primaryUserId: top.userId,
        valueText,
        headline: renderTemplate(template, { userId: top.userId, valueText }),
      };
    }

    if (category === 'best_duo') {
      const top = pairs[0];
      if (!top || top.score <= 0) return null;

      const parts: string[] = [];
      if (top.replyCount > 0) parts.push(`${top.replyCount} yanıt`);
      if (top.repCount > 0) parts.push(`${top.repCount} Rep`);
      const valueText = parts.join(' • ') || `${top.score} etkileşim`;

      return {
        category,
        emoji,
        title,
        primaryUserId: top.userA,
        secondaryUserId: top.userB,
        valueText,
        headline: renderTemplate(template, {
          userId: top.userA,
          userId2: top.userB,
          valueText,
        }),
      };
    }

    if (category === 'silent_killer') {
      const candidates = metrics
        .map((m) => {
          const impact = m.starboardCount * 3 + m.repCount * 2;
          const efficiency = impact / Math.max(5, m.messages);
          return { m, impact, efficiency };
        })
        .filter((x) => x.m.starboardCount >= 1 || x.m.repCount >= 2)
        .sort((a, b) => b.efficiency - a.efficiency || b.impact - a.impact);
      const top = candidates[0]?.m;
      if (!top) return null;

      const parts: string[] = [`${top.messages} mesaj`];
      if (top.starboardCount > 0) parts.push(`${top.starboardCount} Starboard`);
      if (top.repCount > 0) parts.push(`${top.repCount} Rep`);
      const valueText = parts.join(' • ');

      return {
        category,
        emoji,
        title,
        primaryUserId: top.userId,
        valueText,
        headline: renderTemplate(template, { userId: top.userId, valueText }),
      };
    }

    if (category === 'chatterbox') {
      const candidates = metrics
        .filter(
          (m) => m.messages >= ECONOMY_CONFIG.gazette.minChatterboxMessages && m.totalChars > 0,
        )
        .map((m) => ({ m, avgChars: Math.round(m.totalChars / m.messages) }))
        .sort((a, b) => b.avgChars - a.avgChars);
      const top = candidates[0];
      if (!top) return null;

      const valueText = `ort. ${top.avgChars} karakter/mesaj (${top.m.messages} mesaj)`;
      return {
        category,
        emoji,
        title,
        primaryUserId: top.m.userId,
        valueText,
        headline: renderTemplate(template, { userId: top.m.userId, valueText }),
      };
    }

    if (category === 'star_magnet') {
      const top = metrics
        .filter((m) => m.starboardCount > 0)
        .sort((a, b) => b.starboardCount - a.starboardCount)[0];
      if (!top) return null;

      const valueText = `${top.starboardCount} kez Starboard'a çıktı`;
      return {
        category,
        emoji,
        title,
        primaryUserId: top.userId,
        valueText,
        headline: renderTemplate(template, { userId: top.userId, valueText }),
      };
    }

    // emoji_king
    const candidates = metrics
      .map((m) => ({ m, energy: m.repliesReceived + m.reactionsGiven }))
      .filter((x) => x.energy > 0)
      .sort((a, b) => b.energy - a.energy);
    const top = candidates[0]?.m;
    if (!top) return null;

    const valueText = `${top.repliesReceived} yanıt aldı • ${top.reactionsGiven} tepki verdi`;
    return {
      category,
      emoji,
      title,
      primaryUserId: top.userId,
      valueText,
      headline: renderTemplate(template, { userId: top.userId, valueText }),
    };
  }

  async buildEdition(guildId: string, weekKey = this.getCurrentWeekKey()): Promise<GazetteEdition> {
    const [config, metrics, pairs] = await Promise.all([
      this.getConfig(guildId),
      this.repo.getGazetteWeekMetrics(guildId, weekKey),
      this.repo.getGazetteWeekPairs(guildId, weekKey, 10),
    ]);

    const awards: GazetteAwardEntry[] = [];
    for (const category of config.enabledCategories) {
      const award = this.computeAward(category, config, metrics, pairs);
      if (award) awards.push(award);
    }

    const summary: GazetteServerSummary = {
      totalMessages: metrics.reduce((sum, m) => sum + m.messages, 0),
      totalNightMessages: metrics.reduce((sum, m) => sum + m.nightMessages, 0),
      totalReps: metrics.reduce((sum, m) => sum + m.repCount, 0),
      totalStarboards: metrics.reduce((sum, m) => sum + m.starboardCount, 0),
      activeMembers: metrics.length,
      longestSessionMinutes: metrics.reduce(
        (max, m) => Math.max(max, m.longestVoiceSessionMinutes),
        0,
      ),
    };

    return {
      guildId,
      weekKey,
      issueNumber: Math.max(1, config.issueNumber + 1),
      config,
      awards,
      summary,
      customStories: config.customStories,
    };
  }

  async getPersonalReport(
    guildId: string,
    userId: string,
    weekKey = this.getCurrentWeekKey(),
  ): Promise<GazettePersonalReport> {
    const [edition, metrics, pairs] = await Promise.all([
      this.buildEdition(guildId, weekKey),
      this.repo.getGazetteWeekMetrics(guildId, weekKey),
      this.repo.getGazetteWeekPairs(guildId, weekKey, 100),
    ]);

    const mine = metrics.find((m) => m.userId === userId) ?? null;
    const myBestPair = pairs.find((p) => p.userA === userId || p.userB === userId) ?? null;
    const topBuddy = myBestPair
      ? {
          userId: myBestPair.userA === userId ? myBestPair.userB : myBestPair.userA,
          score: myBestPair.score,
          replyCount: myBestPair.replyCount,
          repCount: myBestPair.repCount,
        }
      : null;

    const leadingCategories = edition.awards
      .filter((a) => a.primaryUserId === userId || a.secondaryUserId === userId)
      .map((a) => ({ category: a.category, emoji: a.emoji, title: a.title }));

    return {
      weekKey,
      metrics: mine,
      topBuddy,
      leadingCategories,
    };
  }

  async publishEdition(
    client: Client,
    guildId: string,
    options?: {
      weekKey?: string;
      distributeRewards?: boolean;
      forceChannelId?: string;
      clearStoriesAfter?: boolean;
    },
  ): Promise<PublishGazetteResult> {
    const config = await this.getConfig(guildId);
    const guildSettings = await this.engagement.getGuildSettings(guildId);
    const channelId =
      options?.forceChannelId ?? config.channelId ?? guildSettings.mainChatChannelId;

    if (!channelId) {
      return {
        ok: false,
        message: 'Gazete yayın kanalı ayarlanmamış (`/gazete-ayar takvim kanal:...`).',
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
    const edition = await this.buildEdition(guildId, weekKey);
    const distributeRewards = options?.distributeRewards ?? false;
    const rewardPoints = Math.max(0, config.rewardPoints);

    const uniqueWinnerIds = Array.from(
      new Set(
        edition.awards.flatMap((a) =>
          a.secondaryUserId ? [a.primaryUserId, a.secondaryUserId] : [a.primaryUserId],
        ),
      ),
    );

    const rewardedUserIds: string[] = [];
    if (distributeRewards && rewardPoints > 0) {
      for (const userId of uniqueWinnerIds) {
        await this.engagement.awardBonusPoints(guildId, userId, rewardPoints, 'gazette_featured');
        rewardedUserIds.push(userId);
      }
    }

    const guild = client.guilds?.cache?.get(guildId) ?? null;
    const displayNames = !config.mentionWinners
      ? await resolveDisplayNames(client, guild, uniqueWinnerIds)
      : undefined;

    const card = buildGazetteEditionCard({
      edition,
      isPreview: false,
      rewardsDistributed: distributeRewards && rewardPoints > 0 && rewardedUserIds.length > 0,
      ...(displayNames ? { displayNames } : {}),
    });

    const shouldNotify =
      (config.mentionWinners && uniqueWinnerIds.length > 0) || Boolean(config.mentionRoleId);

    try {
      await channel.send({
        ...v2Payload(card, false, { allowNotifications: shouldNotify }),
        allowedMentions: {
          parse: [],
          users: config.mentionWinners ? uniqueWinnerIds : [],
          roles: config.mentionRoleId ? [config.mentionRoleId] : [],
        },
      });
    } catch (err) {
      logger.warn({ err, guildId, channelId }, 'Failed publishing VisoGazete edition');
      return {
        ok: false,
        message: `<#${channelId}> kanalına **${config.paperName}** basılamadı (yetki kontrolü yapın).`,
      };
    }

    await this.updateConfig(guildId, {
      issueNumber: edition.issueNumber,
      ...(distributeRewards ? { lastPublishedWeek: weekKey } : {}),
      ...(options?.clearStoriesAfter ? { customStories: [] } : {}),
    });

    await this.repo.saveGazetteArchive({
      guildId,
      issueNumber: edition.issueNumber,
      weekKey: edition.weekKey,
      paperName: config.paperName,
      subtitle: config.subtitle,
      accentColorHex: config.accentColorHex,
      tone: config.tone,
      bannerUrl: config.bannerUrl,
      footerText: config.footerText,
      showServerStats: config.showServerStats,
      awards: edition.awards.map((a) => ({
        category: a.category,
        emoji: a.emoji,
        title: a.title,
        headline: a.headline,
        primaryUserId: a.primaryUserId,
        ...(a.secondaryUserId ? { secondaryUserId: a.secondaryUserId } : {}),
      })),
      summary: edition.summary,
      customStories: edition.customStories,
      publishedAt: this.now(),
    });

    void dispatchAuditLog(client as VisoClient, guildId, {
      title: '🗞️ VisoGazete Arşivlendi & Basıldı',
      description: `**${config.paperName} — Sayı #${edition.issueNumber}** (\`${edition.weekKey}\`) <#${channelId}> kanalında yayınlandı ve arşive kaydedildi.`,
      color: UI_COLORS.gold,
    });

    return {
      ok: true,
      message: `**${config.paperName} — Sayı #${edition.issueNumber}** başarıyla <#${channelId}> kanalında yayınlandı!`,
      weekKey,
      channelId,
      issueNumber: edition.issueNumber,
      rewardedUserIds,
    };
  }

  getArchiveList(guildId: string, limit = 25): Promise<GazetteArchivedEdition[]> {
    return this.repo.getGazetteArchiveList(guildId, limit);
  }

  async checkAndPublishDueGuilds(): Promise<void> {
    if (!this.client || !this.client.isReady() || this.checkInFlight) return;
    this.checkInFlight = true;

    try {
      const ctx = getZonedWeekContext(this.now(), this.timeZone);

      for (const guild of this.client.guilds.cache.values()) {
        const config = await this.getConfig(guild.id);
        if (!config.enabled || !config.channelId) continue;
        if (config.lastPublishedWeek === ctx.weekKey) continue;
        if (ctx.weekday !== config.publishWeekday || ctx.hour < config.publishHour) continue;

        const edition = await this.buildEdition(guild.id, ctx.weekKey);
        if (edition.awards.length === 0 && edition.customStories.length === 0) {
          await this.updateConfig(guild.id, { lastPublishedWeek: ctx.weekKey });
          continue;
        }

        await this.publishEdition(this.client, guild.id, {
          weekKey: ctx.weekKey,
          distributeRewards: true,
          clearStoriesAfter: true,
        });
      }
    } catch (err) {
      logger.warn({ err }, 'VisoGazete scheduler check failed');
    } finally {
      this.checkInFlight = false;
    }
  }

  dispose(): void {
    if (this.checkTimer) {
      clearInterval(this.checkTimer);
      this.checkTimer = null;
    }
    this.activeVoiceSessions.clear();
  }
}
