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
  VibeMoodKey,
  WeeklyUserStats,
  WordlePlay,
} from '../db/types.js';
import { dispatchAuditLog } from '../utils/auditLog.js';
import { buildGazetteEditionCard } from '../utils/gazetteUi.js';
import { logger } from '../utils/logger.js';
import {
  formatMinutesTr,
  getPreviousWeekKey,
  getWeekCalendarDays,
  getZonedWeekContext,
} from '../utils/time.js';
import { UI_COLORS, v2Payload } from '../utils/ui.js';
import { resolveDisplayNames, resolveUserAvatarUrl } from '../utils/userNames.js';
import type { EngagementService } from './engagementService.js';
import { VIBE_MOODS } from './vibeCheckService.js';
import { isEligibleVoiceState } from './voiceActivityService.js';

export const ALL_GAZETTE_CATEGORIES: readonly GazetteCategoryKey[] = [
  'night_owl',
  'voice_marathon',
  'best_duo',
  'silent_killer',
  'chatterbox',
  'star_magnet',
  'emoji_king',
  'wordle_master',
  'event_hunter',
];

const LEGACY_GAZETTE_CATEGORIES: readonly GazetteCategoryKey[] = [
  'night_owl',
  'voice_marathon',
  'best_duo',
  'silent_killer',
  'chatterbox',
  'star_magnet',
  'emoji_king',
];

export type GazetteSectionKey = 'voice_night' | 'social' | 'games';

export const GAZETTE_SECTION_ORDER: readonly GazetteSectionKey[] = [
  'voice_night',
  'social',
  'games',
];

export const GAZETTE_SECTION_META: Record<GazetteSectionKey, { emoji: string; title: string }> = {
  voice_night: { emoji: '🎙️', title: 'Gece & Ses Masası' },
  social: { emoji: '💬', title: 'Sohbet & Magazin Masası' },
  games: { emoji: '🎮', title: 'Oyun & Kültür Masası' },
};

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
  section: GazetteSectionKey;
  defaultEmoji: string;
  defaultTitle: string;
  description: string;
  templates: Record<GazetteTone, readonly string[]>;
}

export const GAZETTE_CATEGORY_META: Record<GazetteCategoryKey, GazetteCategoryMeta> = {
  night_owl: {
    key: 'night_owl',
    section: 'voice_night',
    defaultEmoji: '🌙',
    defaultTitle: 'Gece Kuşu',
    description: '02:00–06:00 saatleri arasında en aktif olan üye',
    templates: {
      magazin: [
        'Gece 02:00–06:00 arası uyku nedir bilmeyen {user} objektiflere yakalandı! ({value})',
        'Herkes rüyadayken sunucunun ışığını açık tutan {user} gecelerin yıldızı oldu! ({value})',
        'Gece vardiyasında başrolü kapan {user}, sabah ezanına kadar sohbeti sırtladı! ({value})',
        'Paparazziler sabaha karşı yine {user} peşindeydi — uyku takvimi tamamen iptal! ({value})',
      ],
      resmi: [
        '02:00–06:00 gece diliminde en yüksek aktiviteyi {user} kaydetti. ({value})',
        'Gece saatlerindeki toplam etkileşim liderliği {user} adına tescillendi. ({value})',
        'Haftanın gece nöbeti raporunda zirvede {user} yer aldı. ({value})',
        '02:00–06:00 aralığında kesintisiz aktiflik rekoru {user} tarafından kırıldı. ({value})',
      ],
      kaos: [
        'Yatakla arası bozuk olan {user}, sabaha karşı sunucunun nöbetini tek başına tuttu! ({value})',
        'Biyolojik saati tamamen çöken {user} gece 4’te bile buradaydı! ({value})',
        'Uyku lobisine tek başına direnen {user}, haftanın resmi vampiri seçildi! ({value})',
        'Güneş doğarken hâlâ online olan {user} için acil kahve takviyesi talep edildi! ({value})',
      ],
    },
  },
  voice_marathon: {
    key: 'voice_marathon',
    section: 'voice_night',
    defaultEmoji: '🎙️',
    defaultTitle: 'Loca Müdavimi',
    description: 'Tek seferde kesintisiz en uzun süre seste kalan üye',
    templates: {
      magazin: [
        '{user} ses kanalına bir girdi, çıkışı unuttu — tam **{value}** kesintisiz yayın!',
        'Ses odalarının demirbaşı {user}, tek oturumda **{value}** kalarak haftaya damga vurdu!',
        'Kulaklığını hiç çıkarmayan {user}, **{value}** süren maratonla manşetlerde!',
        'Sunucunun en sadık ses müdavimi {user}: tek nefeste **{value}**!',
      ],
      resmi: [
        'Haftanın tek oturumdaki en uzun ses katılımı **{value}** ile {user} adına kaydedildi.',
        'Kesintisiz ses kanalı süresi sıralamasında {user} **{value}** ile birinci oldu.',
        'Ses aktivitesi verilerine göre en uzun tekil oturumu **{value}** ile {user} gerçekleştirdi.',
        'Bu haftanın ses maratonu unvanı **{value}** performansıyla {user} üyesine verildi.',
      ],
      kaos: [
        'Mikrofonu eriten {user} sesten çıkmayı reddederek **{value}** rekor kırdı!',
        'Ses odasına kira ödeyen {user}, **{value}** boyunca tek bir mola bile vermedi!',
        'Kulaklık kulağına kaynayan {user} tek seferde **{value}** ile efsane oldu!',
        'Discord’un "hâlâ orada mısın?" testinden **{value}** ile geçen {user} alkış topladı!',
      ],
    },
  },
  best_duo: {
    key: 'best_duo',
    section: 'social',
    defaultEmoji: '🤝',
    defaultTitle: 'Haftanın Kankaları',
    description: 'Birbirine en çok yanıt ve Rep atan ikili',
    templates: {
      magazin: [
        'Bu hafta birbirinden ayrılmayan {user} & {user2} ikilisi magazin gündeminde! ({value})',
        'Kırmızı halıda el ele: {user} & {user2} bu haftanın en uyumlu ikilisi seçildi! ({value})',
        'Sohbette nereye baksak {user} & {user2} yan yana — aralarından su sızmıyor! ({value})',
        'Haftanın rüya takımı {user} & {user2}, karşılıklı destekle zirveye oturdu! ({value})',
      ],
      resmi: [
        'Haftanın en yüksek karşılıklı etkileşim skoru {user} ve {user2} arasında ölçüldü. ({value})',
        'Yanıt ve Rep alışverişi verilerinde {user} & {user2} haftanın ikilisi oldu. ({value})',
        'Topluluk içi ikili etkileşim liderliğini {user} ile {user2} paylaştı. ({value})',
        'Karşılıklı iletişim endeksinde bu hafta {user} ve {user2} birinci sırada yer aldı. ({value})',
      ],
      kaos: [
        'Özelden konuşmayı unutup sohbeti ele geçiren {user} & {user2} haftanın kankaları seçildi! ({value})',
        'DM’nin varlığından habersiz {user} & {user2} tüm muhabbeti genel sohbette çevirdi! ({value})',
        'Biri yazmadan diğeri yanıtlayan {user} & {user2} arasında telepati tespit edildi! ({value})',
        'Sunucunun resmi ayrılamaz paketi: {user} & {user2} ({value})',
      ],
    },
  },
  silent_killer: {
    key: 'silent_killer',
    section: 'social',
    defaultEmoji: '👻',
    defaultTitle: 'Sessiz Katil',
    description: 'Az mesajla en yüksek Starboard/Rep verimini toplayan üye',
    templates: {
      magazin: [
        'Az konuştu ama her sözü olay oldu! {user} nokta atışlarıyla dikkat çekti. ({value})',
        'Sohbette nadiren görünüp bütün alkışları toplayan {user}, haftanın gizemli yıldızı! ({value})',
        'Kalite > miktar diyen {user}, birkaç mesajla tüm sahneyi ele geçirdi! ({value})',
        'Sessizce geldi, damgasını vurdu ve gitti: haftanın keskin nişancısı {user}! ({value})',
      ],
      resmi: [
        'Mesaj başına en yüksek Starboard ve Rep oranına {user} ulaştı. ({value})',
        'Etkileşim verimliliği kategorisinde {user} en yüksek skoru elde etti. ({value})',
        'Az mesajla en yüksek topluluk takdirini toplayan üye {user} oldu. ({value})',
        'Haftanın kalite-etki oranında liderlik {user} adına kaydedildi. ({value})',
      ],
      kaos: [
        'Sohbete girip tek cümleyle ortalığı karıştıran {user} sessizce şovu kapattı! ({value})',
        'Gölgeden çıkıp bomba bırakıp kaybolan {user}, haftanın resmi sniper’ı! ({value})',
        '100 mesaj atanlar izlerken {user} iki cümleyle kupayı sırtladı! ({value})',
        'Mikrofonu bırakıp sahneden inen {user} bu hafta nokta atışı dersi verdi! ({value})',
      ],
    },
  },
  chatterbox: {
    key: 'chatterbox',
    section: 'social',
    defaultEmoji: '🗣️',
    defaultTitle: 'Çene Düşüğü',
    description: 'En uzun ortalama mesajı yazan (en az 15 mesaj)',
    templates: {
      magazin: [
        'Roman yazar gibi mesaj atan {user} bu hafta klavyenin hakkını verdi! ({value})',
        'Detaycı anlatımıyla sohbeti köşe yazısına çeviren {user} haftanın yazarı! ({value})',
        'Kısa cevap nedir bilmeyen {user}, her mesajda yeni bir bölüm yayınladı! ({value})',
        'Sunucunun resmi köşe yazarı {user}, paragraf rekoruyla gündemde! ({value})',
      ],
      resmi: [
        'En yüksek ortalama mesaj uzunluğu {user} tarafından elde edildi. ({value})',
        'Mesaj başına karakter ortalamasında {user} haftanın birincisi oldu. ({value})',
        'Haftanın en detaylı yazılı katkılarını {user} sundu. ({value})',
        'Yazılı içerik hacmi ortalamasında {user} zirvede yer aldı. ({value})',
      ],
      kaos: [
        'Tek mesajda tez savunması yazan {user} okuma bayramı ilan ettirdi! ({value})',
        '"Devamını Oku" butonunu icat ettiren {user}, klavyeye acımadı! ({value})',
        'Sohbet kutusunu Word belgesi sanan {user} haftanın destan yazarı oldu! ({value})',
        'Enter tuşunu unutan {user}, tek paragrafta 3 sezonluk hikâye anlattı! ({value})',
      ],
    },
  },
  star_magnet: {
    key: 'star_magnet',
    section: 'social',
    defaultEmoji: '⭐',
    defaultTitle: 'Starboard Yıldızı',
    description: 'Bu hafta Starboard panosuna en çok çıkan üye',
    templates: {
      magazin: [
        'Sözleri altın harflerle Starboard panosuna kazınan {user} haftanın fenomeni! ({value})',
        'Her mesajı efsaneleşen {user}, Starboard müzesinin başköşesine kuruldu! ({value})',
        'Haftanın en çok alkışlanan kalemi {user}, yıldız yağmuruna tutuldu! ({value})',
        'Efsane anlar arşivinde bu hafta en çok {user} imzası vardı! ({value})',
      ],
      resmi: [
        'Hafta boyunca Starboard arşivine en çok giren üye {user} oldu. ({value})',
        'Topluluk tarafından en fazla yıldızlanan mesajların sahibi {user} oldu. ({value})',
        'Starboard kayıtlarında bu haftanın lideri {user} olarak belirlendi. ({value})',
        'Haftanın en çok öne çıkarılan içerikleri {user} tarafından paylaşıldı. ({value})',
      ],
      kaos: [
        'Ne yazsa yıldız yağan {user} Starboard kanalını kendi günlüğüne çevirdi! ({value})',
        'Starboard’da kira ödemeden yaşayan {user} bu hafta yine şov yaptı! ({value})',
        'Sohbette öksürse yıldız toplayan {user}, haftanın altın madeni! ({value})',
        'Botun Starboard motorunu tek başına çalıştıran {user} tebrikleri kabul ediyor! ({value})',
      ],
    },
  },
  emoji_king: {
    key: 'emoji_king',
    section: 'social',
    defaultEmoji: '🔥',
    defaultTitle: 'Sohbetin Ateşi',
    description: 'En çok yanıt alan ve tepki dağıtarak enerjiyi yüksek tutan üye',
    templates: {
      magazin: [
        'Sohbetin nabzını tutan {user} her köşede tepki ve yanıt fırtınası estirdi! ({value})',
        'Girdiği her kanala hayat veren {user}, haftanın en yüksek enerjili ismi oldu! ({value})',
        'Sohbetin dinamosu {user} olmadan bu hafta gerçekten eksik kalırdı! ({value})',
        'Tepkileri ve muhabbetiyle herkesi ekrana kilitleyen {user} haftanın parlayanı! ({value})',
      ],
      resmi: [
        'Alınan yanıt ve verilen tepki toplamında {user} haftanın lideri oldu. ({value})',
        'Sohbet etkileşim ve reaksiyon endeksinde {user} birinci sırada yer aldı. ({value})',
        'Haftalık topluluk enerjisi kategorisinde {user} en yüksek puana ulaştı. ({value})',
        'Yanıt ve tepki katılımında haftanın en aktif üyesi {user} oldu. ({value})',
      ],
      kaos: [
        'Her mesaja tepki basıp herkesi sohbete çeken {user} sunucunun resmi enerji içeceği! ({value})',
        'Sohbet ölmeye kalksa kalp masajı yapan {user} bu hafta yine alev aldı! ({value})',
        'Emoji butonunu aşındıran {user} tek başına 3 kanalın nabzını yükseltti! ({value})',
        'Sohbetteki gürültü ve neşenin baş sorumlusu {user} gözaltına alındı! ({value})',
      ],
    },
  },
  wordle_master: {
    key: 'wordle_master',
    section: 'games',
    defaultEmoji: '🟩',
    defaultTitle: 'Wordle Dâhisi',
    description: 'Bu hafta Günlük Türkçe Wordle’da en çok ve en az hamlede çözüm yapan üye',
    templates: {
      magazin: [
        '5 harfli kelimelerin korkulu rüyası {user}, bu hafta Wordle tahtasını fethetti! ({value})',
        'TDK’yı cebinde gezdiren {user}, yeşil kutucuk yağmuruyla zirvede! ({value})',
        'Her gün nokta atışı tahminlerle şaşırtan {user} haftanın kelime ustası oldu! ({value})',
        'Kelime hazinesiyle rakiplerine göz açtırmayan {user} Wordle tahtının sahibi! ({value})',
      ],
      resmi: [
        'Haftalık Günlük Türkçe Wordle performansında {user} birinci sırada yer aldı. ({value})',
        'En yüksek çözüm sayısı ve hamle verimliliğiyle {user} haftanın Wordle lideri oldu. ({value})',
        'Bu haftanın kelime bulmacası klasmanında zirve {user} adına kaydedildi. ({value})',
        'Günlük Wordle istatistiklerinde haftanın en istikrarlı oyuncusu {user} oldu. ({value})',
      ],
      kaos: [
        'Sözlüğü yutmuş gibi oynayan {user}, Wordle botunu terletti! ({value})',
        'Millet 6. tahminde ter dökerken {user} yeşil kareleri dizip geçti! ({value})',
        'TDK Başkanı gizli hesapla aramızda mı? {user} bu hafta Wordle’ı dağıttı! ({value})',
        'Kafasında 5 harfli radarla gezen {user}, haftanın Wordle canavarı! ({value})',
      ],
    },
  },
  event_hunter: {
    key: 'event_hunter',
    section: 'games',
    defaultEmoji: '🎪',
    defaultTitle: 'Etkinlik Avcısı',
    description: 'Bu hafta sohbet etkinliklerinde en çok galibiyet toplayan üye',
    templates: {
      magazin: [
        'Etkinlik zili çaldığı an sahneye fırlayan {user} kupaları silip süpürdü! ({value})',
        'Refleksleriyle rakiplerini çaresiz bırakan {user}, haftanın etkinlik yıldızı! ({value})',
        'Sayı tahmini, kelime, bilgi demeden hepsini toplayan {user} zirvede! ({value})',
        'Etkinlik kanalının yenilmez ismi {user} bu hafta yine podyumun tepesinde! ({value})',
      ],
      resmi: [
        'Hafta boyunca düzenlenen sohbet etkinliklerinde en fazla galibiyeti {user} elde etti. ({value})',
        'Etkinlik şampiyonluk sıralamasında {user} haftayı birinci tamamladı. ({value})',
        'Bu haftanın en yüksek etkinlik kazanım sayısı {user} adına tescillendi. ({value})',
        'Topluluk etkinlikleri genel klasmanında {user} liderlik koltuğuna oturdu. ({value})',
      ],
      kaos: [
        'Bot soruyu bitirmeden cevabı yapıştıran {user} etkinlik kanalını tekeline aldı! ({value})',
        'Klavyesinde nitro takılı olduğundan şüphelenilen {user}, tüm ödülleri süpürdü! ({value})',
        'Diğerleri soruyu okurken {user} çoktan VP’leri cebine indirmişti! ({value})',
        'Etkinlik kanalında {user} görünce herkesin şansı %80 düşüyor! ({value})',
      ],
    },
  },
};

export interface GazetteRunnerUp {
  primaryUserId: string;
  secondaryUserId?: string;
  valueText: string;
}

export interface GazetteAwardEntry {
  category: GazetteCategoryKey;
  section: GazetteSectionKey;
  emoji: string;
  title: string;
  primaryUserId: string;
  secondaryUserId?: string;
  valueText: string;
  headline: string;
  runnerUp?: GazetteRunnerUp;
}

export interface GazetteCoverMvp {
  userId: string;
  awardCount: number;
  awardBadges: string[];
  blurb: string;
}

export interface GazetteServerSummary {
  totalMessages: number;
  totalNightMessages: number;
  totalReps: number;
  totalStarboards: number;
  activeMembers: number;
  longestSessionMinutes: number;
  prevTotalMessages: number;
  messagesDeltaPct: number | null;
  dominantVibeText: string | null;
  totalWordleWins: number;
  totalEventWins: number;
}

export interface GazetteEdition {
  guildId: string;
  weekKey: string;
  issueNumber: number;
  config: GazetteConfig;
  mvp: GazetteCoverMvp | null;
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

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pickRotatingTemplate(templates: readonly string[], seed: string): string {
  if (templates.length === 0) return '{user} ({value})';
  return templates[hashSeed(seed) % templates.length]!;
}

export function collectGazetteUserIds(edition: GazetteEdition): string[] {
  const ids = new Set<string>();
  if (edition.mvp) ids.add(edition.mvp.userId);
  for (const award of edition.awards) {
    ids.add(award.primaryUserId);
    if (award.secondaryUserId) ids.add(award.secondaryUserId);
    if (award.runnerUp) {
      ids.add(award.runnerUp.primaryUserId);
      if (award.runnerUp.secondaryUserId) ids.add(award.runnerUp.secondaryUserId);
    }
  }
  return Array.from(ids);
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
    let enabledCategories =
      existing.enabledCategories.length > 0
        ? [...existing.enabledCategories]
        : [...defaults.enabledCategories];

    // If a guild had all 7 legacy categories enabled (never customized off), auto-enable new v2 categories
    const hadAllLegacy = LEGACY_GAZETTE_CATEGORIES.every((c) => enabledCategories.includes(c));
    if (hadAllLegacy && enabledCategories.length === LEGACY_GAZETTE_CATEGORIES.length) {
      enabledCategories = [...ALL_GAZETTE_CATEGORIES];
    }

    return {
      ...defaults,
      ...existing,
      enabledCategories,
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
    extra: {
      weekKey: string;
      issueNumber: number;
      wordlePlays: WordlePlay[];
      eventWinners: WeeklyUserStats[];
    },
  ): GazetteAwardEntry | null {
    const meta = GAZETTE_CATEGORY_META[category];
    const override = config.categoryOverrides[category];
    const emoji = override?.emoji?.trim() || meta.defaultEmoji;
    const title = override?.title?.trim() || meta.defaultTitle;
    const template =
      override?.template?.trim() ||
      pickRotatingTemplate(
        meta.templates[config.tone],
        `${config.guildId}:${extra.weekKey}:${extra.issueNumber}:${category}`,
      );

    if (category === 'night_owl') {
      const candidates = metrics
        .map((m) => ({ m, score: m.nightMessages + m.nightVoiceMinutes * 2 }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score);
      const top = candidates[0]?.m;
      if (!top) return null;

      const formatNight = (u: GazetteUserMetrics) => {
        const parts: string[] = [];
        if (u.nightMessages > 0) parts.push(`${u.nightMessages} gece mesajı`);
        if (u.nightVoiceMinutes > 0)
          parts.push(`${formatMinutesTr(u.nightVoiceMinutes)} gece sesi`);
        return parts.join(' • ');
      };

      const valueText = formatNight(top);
      const second = candidates[1]?.m;
      return {
        category,
        section: meta.section,
        emoji,
        title,
        primaryUserId: top.userId,
        valueText,
        headline: renderTemplate(template, { userId: top.userId, valueText }),
        ...(second
          ? { runnerUp: { primaryUserId: second.userId, valueText: formatNight(second) } }
          : {}),
      };
    }

    if (category === 'voice_marathon') {
      const candidates = metrics
        .filter((m) => m.longestVoiceSessionMinutes > 0)
        .sort((a, b) => b.longestVoiceSessionMinutes - a.longestVoiceSessionMinutes);
      const top = candidates[0];
      if (!top) return null;

      const valueText = formatMinutesTr(top.longestVoiceSessionMinutes);
      const second = candidates[1];
      return {
        category,
        section: meta.section,
        emoji,
        title,
        primaryUserId: top.userId,
        valueText,
        headline: renderTemplate(template, { userId: top.userId, valueText }),
        ...(second
          ? {
              runnerUp: {
                primaryUserId: second.userId,
                valueText: formatMinutesTr(second.longestVoiceSessionMinutes),
              },
            }
          : {}),
      };
    }

    if (category === 'best_duo') {
      const validPairs = pairs.filter((p) => p.score > 0);
      const top = validPairs[0];
      if (!top) return null;

      const formatPair = (p: GazettePairMetrics) => {
        const parts: string[] = [];
        if (p.replyCount > 0) parts.push(`${p.replyCount} yanıt`);
        if (p.repCount > 0) parts.push(`${p.repCount} Rep`);
        return parts.join(' • ') || `${p.score} etkileşim`;
      };

      const valueText = formatPair(top);
      const second = validPairs[1];
      return {
        category,
        section: meta.section,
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
        ...(second
          ? {
              runnerUp: {
                primaryUserId: second.userA,
                secondaryUserId: second.userB,
                valueText: formatPair(second),
              },
            }
          : {}),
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

      const formatSilent = (u: GazetteUserMetrics) => {
        const parts: string[] = [`${u.messages} mesaj`];
        if (u.starboardCount > 0) parts.push(`${u.starboardCount} Starboard`);
        if (u.repCount > 0) parts.push(`${u.repCount} Rep`);
        return parts.join(' • ');
      };

      const valueText = formatSilent(top);
      const second = candidates[1]?.m;
      return {
        category,
        section: meta.section,
        emoji,
        title,
        primaryUserId: top.userId,
        valueText,
        headline: renderTemplate(template, { userId: top.userId, valueText }),
        ...(second
          ? { runnerUp: { primaryUserId: second.userId, valueText: formatSilent(second) } }
          : {}),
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
      const second = candidates[1];
      return {
        category,
        section: meta.section,
        emoji,
        title,
        primaryUserId: top.m.userId,
        valueText,
        headline: renderTemplate(template, { userId: top.m.userId, valueText }),
        ...(second
          ? {
              runnerUp: {
                primaryUserId: second.m.userId,
                valueText: `ort. ${second.avgChars} karakter`,
              },
            }
          : {}),
      };
    }

    if (category === 'star_magnet') {
      const candidates = metrics
        .filter((m) => m.starboardCount > 0)
        .sort((a, b) => b.starboardCount - a.starboardCount);
      const top = candidates[0];
      if (!top) return null;

      const valueText = `${top.starboardCount} kez Starboard'a çıktı`;
      const second = candidates[1];
      return {
        category,
        section: meta.section,
        emoji,
        title,
        primaryUserId: top.userId,
        valueText,
        headline: renderTemplate(template, { userId: top.userId, valueText }),
        ...(second
          ? {
              runnerUp: {
                primaryUserId: second.userId,
                valueText: `${second.starboardCount} Starboard`,
              },
            }
          : {}),
      };
    }

    if (category === 'wordle_master') {
      const byUser = new Map<
        string,
        { wins: number; totalAttempts: number; bestAttempts: number }
      >();
      for (const play of extra.wordlePlays) {
        if (play.status !== 'won') continue;
        const curr = byUser.get(play.userId) ?? { wins: 0, totalAttempts: 0, bestAttempts: 6 };
        curr.wins += 1;
        curr.totalAttempts += play.attempts;
        curr.bestAttempts = Math.min(curr.bestAttempts, play.attempts);
        byUser.set(play.userId, curr);
      }

      const candidates = Array.from(byUser.entries())
        .map(([userId, stat]) => ({
          userId,
          wins: stat.wins,
          avgAttempts: stat.totalAttempts / stat.wins,
          bestAttempts: stat.bestAttempts,
        }))
        .sort(
          (a, b) =>
            b.wins - a.wins || a.avgAttempts - b.avgAttempts || a.bestAttempts - b.bestAttempts,
        );

      const top = candidates[0];
      if (!top) return null;

      const formatWordle = (c: (typeof candidates)[number]) =>
        `${c.wins} çözüm • ort. ${c.avgAttempts.toFixed(1)}/6`;
      const valueText = formatWordle(top);
      const second = candidates[1];

      return {
        category,
        section: meta.section,
        emoji,
        title,
        primaryUserId: top.userId,
        valueText,
        headline: renderTemplate(template, { userId: top.userId, valueText }),
        ...(second
          ? { runnerUp: { primaryUserId: second.userId, valueText: formatWordle(second) } }
          : {}),
      };
    }

    if (category === 'event_hunter') {
      const candidates = extra.eventWinners
        .filter((w) => w.eventWins > 0)
        .sort((a, b) => b.eventWins - a.eventWins);
      const top = candidates[0];
      if (!top) return null;

      const valueText = `${top.eventWins} etkinlik galibiyeti`;
      const second = candidates[1];
      return {
        category,
        section: meta.section,
        emoji,
        title,
        primaryUserId: top.userId,
        valueText,
        headline: renderTemplate(template, { userId: top.userId, valueText }),
        ...(second
          ? {
              runnerUp: {
                primaryUserId: second.userId,
                valueText: `${second.eventWins} galibiyet`,
              },
            }
          : {}),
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
    const second = candidates[1]?.m;
    return {
      category,
      section: meta.section,
      emoji,
      title,
      primaryUserId: top.userId,
      valueText,
      headline: renderTemplate(template, { userId: top.userId, valueText }),
      ...(second
        ? {
            runnerUp: {
              primaryUserId: second.userId,
              valueText: `${second.repliesReceived + second.reactionsGiven} etkileşim`,
            },
          }
        : {}),
    };
  }

  private computeCoverMvp(
    config: GazetteConfig,
    awards: GazetteAwardEntry[],
    metrics: GazetteUserMetrics[],
    weekKey: string,
    issueNumber: number,
  ): GazetteCoverMvp | null {
    if (awards.length === 0) return null;

    const awardsByUser = new Map<string, string[]>();
    for (const award of awards) {
      const badge = `${award.emoji} ${award.title}`;
      const listA = awardsByUser.get(award.primaryUserId) ?? [];
      listA.push(badge);
      awardsByUser.set(award.primaryUserId, listA);

      if (award.secondaryUserId) {
        const listB = awardsByUser.get(award.secondaryUserId) ?? [];
        listB.push(badge);
        awardsByUser.set(award.secondaryUserId, listB);
      }
    }

    const metricMap = new Map(metrics.map((m) => [m.userId, m]));
    const ranked = Array.from(awardsByUser.entries())
      .map(([userId, badges]) => {
        const m = metricMap.get(userId);
        const activityScore =
          (m?.messages ?? 0) +
          (m?.repCount ?? 0) * 15 +
          (m?.starboardCount ?? 0) * 25 +
          (m?.longestVoiceSessionMinutes ?? 0) * 2 +
          (m?.repliesReceived ?? 0) * 3;
        return { userId, badges, count: badges.length, activityScore };
      })
      .sort((a, b) => b.count - a.count || b.activityScore - a.activityScore);

    const winner = ranked[0];
    if (!winner) return null;

    const blurbPool: Record<GazetteTone, readonly string[]> = {
      magazin: [
        'Bu haftanın manşetlerine adını altın harflerle yazdıran kapak yüzümüz!',
        'Objektifler nereye dönse karşımıza çıktı — haftanın tartışmasız başrolü!',
        'Sohbetten sese her köşede iz bırakan haftanın en çok konuşulan ismi!',
      ],
      resmi: [
        'Haftalık çoklu kategori performansında genel klasman birincisi olarak öne çıktı.',
        'Haftanın en yüksek genel topluluk katkı endeksine ulaşan üye oldu.',
        'Birden fazla alanda sergilediği istikrarla haftanın kapak yıldızı seçildi.',
      ],
      kaos: [
        'Sunucuyu tek başına sırtlayıp gazetenin kapağına zorla giren efsane!',
        'Bu hafta her taşın altından çıktı — ödülleri bavulla eve götürüyor!',
        'Botun istatistik motorunu en çok mesaiye bırakan haftanın baş kahramanı!',
      ],
    };

    return {
      userId: winner.userId,
      awardCount: winner.count,
      awardBadges: winner.badges,
      blurb: pickRotatingTemplate(
        blurbPool[config.tone],
        `mvp:${config.guildId}:${weekKey}:${issueNumber}`,
      ),
    };
  }

  async buildEdition(guildId: string, weekKey = this.getCurrentWeekKey()): Promise<GazetteEdition> {
    const prevWeekKey = getPreviousWeekKey(weekKey);
    const weekDays = getWeekCalendarDays(weekKey);

    const [config, metrics, pairs, prevMetrics, eventWinners, wordleByDay, vibeByDay] =
      await Promise.all([
        this.getConfig(guildId),
        this.repo.getGazetteWeekMetrics(guildId, weekKey),
        this.repo.getGazetteWeekPairs(guildId, weekKey, 10),
        prevWeekKey ? this.repo.getGazetteWeekMetrics(guildId, prevWeekKey) : Promise.resolve([]),
        this.repo.getWeeklyTop(guildId, weekKey, 'eventWins', 5),
        Promise.all(weekDays.map((day) => this.repo.getWordleDayPlays(guildId, day))),
        Promise.all(weekDays.map((day) => this.repo.getVibeCheckDay(guildId, day))),
      ]);

    const wordlePlays = wordleByDay.flat();
    const issueNumber = Math.max(1, config.issueNumber + 1);

    const awards: GazetteAwardEntry[] = [];
    for (const category of config.enabledCategories) {
      const award = this.computeAward(category, config, metrics, pairs, {
        weekKey,
        issueNumber,
        wordlePlays,
        eventWinners,
      });
      if (award) awards.push(award);
    }

    const totalMessages = metrics.reduce((sum, m) => sum + m.messages, 0);
    const prevTotalMessages = prevMetrics.reduce((sum, m) => sum + m.messages, 0);
    const messagesDeltaPct =
      prevTotalMessages > 0
        ? Math.round(((totalMessages - prevTotalMessages) / prevTotalMessages) * 100)
        : null;

    // Aggregate weekly dominant Vibe Check mood
    const vibeCounts: Record<VibeMoodKey, number> = {
      energetic: 0,
      gaming: 0,
      chill: 0,
      tired: 0,
      low: 0,
    };
    let totalVibeVotes = 0;
    for (const dayState of vibeByDay) {
      if (!dayState) continue;
      for (const mood of Object.values(dayState.votes)) {
        if (mood in vibeCounts) {
          vibeCounts[mood] += 1;
          totalVibeVotes += 1;
        }
      }
    }
    let dominantVibeText: string | null = null;
    if (totalVibeVotes > 0) {
      const topMood = [...VIBE_MOODS].sort((a, b) => vibeCounts[b.key] - vibeCounts[a.key])[0];
      if (topMood && vibeCounts[topMood.key] > 0) {
        const pct = Math.round((vibeCounts[topMood.key] / totalVibeVotes) * 100);
        dominantVibeText = `${topMood.emoji} ${topMood.label} (%${pct})`;
      }
    }

    const summary: GazetteServerSummary = {
      totalMessages,
      totalNightMessages: metrics.reduce((sum, m) => sum + m.nightMessages, 0),
      totalReps: metrics.reduce((sum, m) => sum + m.repCount, 0),
      totalStarboards: metrics.reduce((sum, m) => sum + m.starboardCount, 0),
      activeMembers: metrics.length,
      longestSessionMinutes: metrics.reduce(
        (max, m) => Math.max(max, m.longestVoiceSessionMinutes),
        0,
      ),
      prevTotalMessages,
      messagesDeltaPct,
      dominantVibeText,
      totalWordleWins: wordlePlays.filter((p) => p.status === 'won').length,
      totalEventWins: eventWinners.reduce((sum, w) => sum + w.eventWins, 0),
    };

    const mvp = this.computeCoverMvp(config, awards, metrics, weekKey, issueNumber);

    return {
      guildId,
      weekKey,
      issueNumber,
      config,
      mvp,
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
    const allUserIds = collectGazetteUserIds(edition);
    const [displayNames, mvpAvatarUrl] = await Promise.all([
      resolveDisplayNames(client, guild, allUserIds),
      edition.mvp ? resolveUserAvatarUrl(client, guild, edition.mvp.userId) : Promise.resolve(null),
    ]);

    const card = buildGazetteEditionCard({
      edition,
      isPreview: false,
      rewardsDistributed: distributeRewards && rewardPoints > 0 && rewardedUserIds.length > 0,
      displayNames,
      ...(mvpAvatarUrl ? { mvpAvatarUrl } : {}),
      ...(guild?.iconURL({ size: 256 }) ? { guildIconUrl: guild.iconURL({ size: 256 })! } : {}),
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
        ...(a.runnerUp
          ? {
              runnerUpText: a.runnerUp.secondaryUserId
                ? `${displayNames[a.runnerUp.primaryUserId] ?? `Üye (${a.runnerUp.primaryUserId.slice(-4)})`} & ${displayNames[a.runnerUp.secondaryUserId] ?? `Üye (${a.runnerUp.secondaryUserId.slice(-4)})`} (${a.runnerUp.valueText})`
                : `${displayNames[a.runnerUp.primaryUserId] ?? `Üye (${a.runnerUp.primaryUserId.slice(-4)})`} (${a.runnerUp.valueText})`,
            }
          : {}),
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
