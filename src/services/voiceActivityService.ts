import type {
  Client,
  Guild,
  GuildMember,
  Message,
  VoiceBasedChannel,
  VoiceState,
} from 'discord.js';
import { ECONOMY_CONFIG } from '../config/economy.js';
import { logger } from '../utils/logger.js';
import { scheduleMessagesDeletion } from '../utils/messageCleanup.js';
import { v2Payload } from '../utils/ui.js';
import {
  buildVoiceHappyHourEndCard,
  buildVoiceHappyHourStartCard,
  type LiveVoiceChannelSummary,
} from '../utils/voiceUi.js';
import type { EngagementService, GuildSettings } from './engagementService.js';

interface ActiveVoiceHappyHour {
  endsAtMs: number;
  rewardPoints: number;
  rewardedUsers: Set<string>;
  timer: ReturnType<typeof setTimeout>;
}

interface VoiceChannelSessionState {
  active: ActiveVoiceHappyHour | null;
  lastCheckedHourKey: string | null;
}

export function isEligibleVoiceState(params: {
  isBot: boolean;
  channelId: string | null;
  afkChannelId: string | null;
  selfDeaf: boolean | null;
  serverDeaf: boolean | null;
}): boolean {
  if (params.isBot || !params.channelId) return false;
  if (params.afkChannelId && params.channelId === params.afkChannelId) return false;
  if (params.selfDeaf || params.serverDeaf) return false;
  return true;
}

export type VoiceHappyHourEvaluation =
  | { type: 'none' }
  | {
      type: 'started';
      endsAtMs: number;
      activeCount: number;
      rewardPoints: number;
      winnerIds: string[];
    }
  | { type: 'rewarded_new'; newlyRewardedIds: string[]; rewardPoints: number };

export class VoiceActivityService {
  private readonly engagement: EngagementService;
  private readonly now: () => number;
  private readonly random: () => number;
  private readonly timeZone: string;
  private readonly onVoiceMinute?: (
    guildId: string,
    userId: string,
    minutes: number,
  ) => Promise<void>;
  private readonly onVoiceChannelTick?: (
    guildId: string,
    participants: Array<{ userId: string; streaming: boolean; selfVideo: boolean }>,
  ) => Promise<void>;
  private readonly channels = new Map<string, VoiceChannelSessionState>();
  private readonly happyHourStartMessages = new Map<string, Promise<Message[]>>();
  private readonly deleteTimers = new Set<ReturnType<typeof setTimeout>>();
  private alignTimer: ReturnType<typeof setTimeout> | null = null;
  private tickInterval: ReturnType<typeof setInterval> | null = null;
  private client: Client | null = null;
  private tickInFlight = false;

  constructor(
    engagement: EngagementService,
    options?: {
      now?: () => number;
      random?: () => number;
      timeZone?: string;
      onVoiceMinute?: (guildId: string, userId: string, minutes: number) => Promise<void>;
      onVoiceChannelTick?: (
        guildId: string,
        participants: Array<{ userId: string; streaming: boolean; selfVideo: boolean }>,
      ) => Promise<void>;
    },
  ) {
    this.engagement = engagement;
    this.now = options?.now ?? (() => Date.now());
    this.random = options?.random ?? (() => Math.random());
    this.timeZone = options?.timeZone ?? 'Europe/Istanbul';
    if (options?.onVoiceMinute) {
      this.onVoiceMinute = options.onVoiceMinute;
    }
    if (options?.onVoiceChannelTick) {
      this.onVoiceChannelTick = options.onVoiceChannelTick;
    }
  }

  start(client: Client): void {
    this.client = client;
    if (this.alignTimer || this.tickInterval) return;

    // Align ticks near :05 of every minute so xx:00 top-of-hour rolls never drift past minute 0.
    const msIntoMinute = this.now() % 60_000;
    const delayToNextMinute05 = (65_000 - msIntoMinute) % 60_000 || 60_000;

    this.alignTimer = setTimeout(() => {
      this.alignTimer = null;
      void this.runTick();
      this.tickInterval = setInterval(() => {
        void this.runTick();
      }, ECONOMY_CONFIG.voice.tickIntervalMs);
      this.tickInterval.unref();
    }, delayToNextMinute05);
    this.alignTimer.unref();
  }

  private getHourContext(timestampMs: number): { hourKey: string; minute: number } {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: this.timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date(timestampMs));

    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
    return {
      hourKey: `${get('year')}-${get('month')}-${get('day')}T${get('hour')}`,
      minute: Number(get('minute')),
    };
  }

  private getChannelState(key: string): VoiceChannelSessionState {
    let state = this.channels.get(key);
    if (!state) {
      state = { active: null, lastCheckedHourKey: null };
      this.channels.set(key, state);
    }
    return state;
  }

  getEligibleMembers(channel: VoiceBasedChannel, guild: Guild): GuildMember[] {
    if (guild.afkChannelId && channel.id === guild.afkChannelId) {
      return [];
    }

    const eligible: GuildMember[] = [];
    for (const member of channel.members.values()) {
      const vs = member.voice;
      if (
        isEligibleVoiceState({
          isBot: member.user.bot,
          channelId: vs.channelId,
          afkChannelId: guild.afkChannelId,
          selfDeaf: vs.selfDeaf,
          serverDeaf: vs.serverDeaf,
        })
      ) {
        eligible.push(member);
      }
    }
    return eligible;
  }

  describeMemberVoiceStatus(member: GuildMember, guild: Guild, settings: GuildSettings): string {
    const vs = member.voice;
    if (!vs.channelId || !vs.channel) {
      return 'Şu an bir ses kanalında değilsin.';
    }
    if (guild.afkChannelId && vs.channelId === guild.afkChannelId) {
      return `<#${vs.channelId}> AFK kanalı olduğu için süre işlemiyor.`;
    }
    if (vs.selfDeaf || vs.serverDeaf) {
      return `<#${vs.channelId}> kanalındasın ama **kulaklık kapalı (deaf)** olduğu için süre işlemiyor.`;
    }

    const eligible = this.getEligibleMembers(vs.channel, guild);
    if (eligible.length < settings.voiceMinMembers) {
      return `<#${vs.channelId}> kanalındasın ancak ödül için en az **${settings.voiceMinMembers} aktif üye** gerekiyor (şu an \`${eligible.length}\`).`;
    }

    const hhState = this.channels.get(`${guild.id}:${vs.channelId}`)?.active;
    const hhSuffix =
      hhState && this.now() < hhState.endsAtMs ? ' • 🎉 **Ses Happy Hour Aktif!**' : '';
    return `<#${vs.channelId}> kanalında aktifsin (\`${eligible.length}\` aktif üye)${hhSuffix}.`;
  }

  getLiveVoiceChannels(guild: Guild): LiveVoiceChannelSummary[] {
    const nowMs = this.now();
    const summaries: LiveVoiceChannelSummary[] = [];

    for (const channel of guild.channels.cache.values()) {
      if (!channel.isVoiceBased()) continue;
      const eligible = this.getEligibleMembers(channel, guild);
      if (eligible.length === 0) continue;

      const state = this.channels.get(`${guild.id}:${channel.id}`);
      const happyHourEndsAtMs =
        state?.active && nowMs < state.active.endsAtMs ? state.active.endsAtMs : null;

      summaries.push({
        channelId: channel.id,
        activeCount: eligible.length,
        happyHourEndsAtMs,
      });
    }

    return summaries.sort((a, b) => b.activeCount - a.activeCount);
  }

  async evaluateHappyHourPresence(params: {
    guildId: string;
    channelId: string;
    eligibleUserIds: string[];
    settings: GuildSettings;
    onEnd: (winnerIds: string[], rewardPoints: number) => void;
  }): Promise<VoiceHappyHourEvaluation> {
    const { guildId, channelId, eligibleUserIds, settings, onEnd } = params;
    if (!settings.voiceHappyHourEnabled) {
      return { type: 'none' };
    }

    const key = `${guildId}:${channelId}`;
    const state = this.getChannelState(key);
    const timestamp = this.now();

    if (state.active) {
      if (timestamp >= state.active.endsAtMs) {
        clearTimeout(state.active.timer);
        const winners = Array.from(state.active.rewardedUsers);
        const rewardPoints = state.active.rewardPoints;
        state.active = null;
        onEnd(winners, rewardPoints);
        return { type: 'none' };
      }

      const newlyRewardedIds: string[] = [];
      for (const userId of eligibleUserIds) {
        if (!state.active.rewardedUsers.has(userId)) {
          state.active.rewardedUsers.add(userId);
          await this.engagement.awardVoiceHappyHourBonus(
            guildId,
            userId,
            state.active.rewardPoints,
          );
          newlyRewardedIds.push(userId);
        }
      }

      if (newlyRewardedIds.length > 0) {
        return {
          type: 'rewarded_new',
          newlyRewardedIds,
          rewardPoints: state.active.rewardPoints,
        };
      }
      return { type: 'none' };
    }

    const { hourKey, minute } = this.getHourContext(timestamp);
    if (minute !== 0) {
      return { type: 'none' };
    }

    if (eligibleUserIds.length < settings.voiceHappyHourTriggerUsers) {
      return { type: 'none' };
    }

    if (state.lastCheckedHourKey === hourKey) {
      return { type: 'none' };
    }

    // Roll strictly once per xx:00 hour once minimum voice population is reached
    state.lastCheckedHourKey = hourKey;
    const chance = Math.max(0, Math.min(100, settings.voiceHappyHourChancePercent)) / 100;
    if (this.random() >= chance) {
      return { type: 'none' };
    }

    const endsAtMs = timestamp + ECONOMY_CONFIG.voice.happyHourDurationMs;
    const rewardPoints = settings.voiceHappyHourRewardPoints;
    const rewardedUsers = new Set<string>();

    for (const userId of eligibleUserIds) {
      rewardedUsers.add(userId);
      await this.engagement.awardVoiceHappyHourBonus(guildId, userId, rewardPoints);
    }

    const timer = setTimeout(() => {
      const current = this.channels.get(key);
      if (!current?.active) return;
      const winners = Array.from(current.active.rewardedUsers);
      const pts = current.active.rewardPoints;
      current.active = null;
      onEnd(winners, pts);
    }, ECONOMY_CONFIG.voice.happyHourDurationMs);
    timer.unref();

    state.active = {
      endsAtMs,
      rewardPoints,
      rewardedUsers,
      timer,
    };

    return {
      type: 'started',
      endsAtMs,
      activeCount: eligibleUserIds.length,
      rewardPoints,
      winnerIds: Array.from(rewardedUsers),
    };
  }

  private async sendVoiceHappyHourAnnouncement(
    guild: Guild,
    voiceChannel: VoiceBasedChannel,
    settings: GuildSettings,
    payloadBuilder: () => ReturnType<typeof v2Payload>,
  ): Promise<Message[]> {
    const targetIds = new Set<string>();
    if (
      settings.voiceAnnounceChannelId &&
      settings.voiceAnnounceChannelId !== settings.mainChatChannelId
    ) {
      targetIds.add(settings.voiceAnnounceChannelId);
    }
    if (voiceChannel.isTextBased()) {
      targetIds.add(voiceChannel.id);
    }

    const sentMessages: Message[] = [];
    for (const channelId of targetIds) {
      try {
        const ch = await guild.channels.fetch(channelId).catch(() => null);
        if (!ch || !ch.isTextBased() || !('send' in ch)) continue;
        const sent = await ch.send(payloadBuilder());
        sentMessages.push(sent);
      } catch (err) {
        logger.debug({ err, guildId: guild.id, channelId }, 'Could not send voice announcement');
      }
    }
    return sentMessages;
  }

  private async processChannelHappyHour(
    guild: Guild,
    channel: VoiceBasedChannel,
    settings: GuildSettings,
    eligibleUserIds: string[],
  ): Promise<void> {
    const key = `${guild.id}:${channel.id}`;
    const outcome = await this.evaluateHappyHourPresence({
      guildId: guild.id,
      channelId: channel.id,
      eligibleUserIds,
      settings,
      onEnd: (winnerIds, rewardPoints) => {
        const startPromise = this.happyHourStartMessages.get(key);
        this.happyHourStartMessages.delete(key);

        void (async () => {
          const [startMessages, endMessages] = await Promise.all([
            startPromise ?? Promise.resolve([]),
            this.sendVoiceHappyHourAnnouncement(guild, channel, settings, () => ({
              ...v2Payload(
                buildVoiceHappyHourEndCard({
                  channelId: channel.id,
                  winnerIds,
                  rewardPoints,
                }),
              ),
              allowedMentions: {
                users: settings.voiceHappyHourMentionUsers ? winnerIds : [],
              },
            })),
          ]);

          scheduleMessagesDeletion(
            [...startMessages, ...endMessages],
            ECONOMY_CONFIG.voice.happyHourMessageDeleteDelayMs,
            this.deleteTimers,
          );
        })();
      },
    });

    if (outcome.type === 'started') {
      const startPromise = this.sendVoiceHappyHourAnnouncement(guild, channel, settings, () =>
        v2Payload(
          buildVoiceHappyHourStartCard({
            channelId: channel.id,
            endsAtMs: outcome.endsAtMs,
            rewardPoints: outcome.rewardPoints,
            activeCount: outcome.activeCount,
          }),
        ),
      );
      this.happyHourStartMessages.set(key, startPromise);
      await startPromise;
    }
  }

  async handleVoiceStateUpdate(oldState: VoiceState, newState: VoiceState): Promise<void> {
    if (newState.member?.user.bot || oldState.member?.user.bot) return;

    const guild = newState.guild ?? oldState.guild;
    const channel = newState.channel;
    if (!channel || !channel.isVoiceBased()) return;

    const settings = await this.engagement.getGuildSettings(guild.id);
    if (!settings.voiceHappyHourEnabled) return;

    const eligible = this.getEligibleMembers(channel, guild).map((m) => m.id);
    await this.processChannelHappyHour(guild, channel, settings, eligible);
  }

  async runTick(): Promise<void> {
    if (!this.client || !this.client.isReady() || this.tickInFlight) return;
    this.tickInFlight = true;

    try {
      for (const guild of this.client.guilds.cache.values()) {
        const settings = await this.engagement.getGuildSettings(guild.id);

        for (const channel of guild.channels.cache.values()) {
          if (!channel.isVoiceBased()) continue;
          const eligible = this.getEligibleMembers(channel, guild);
          if (eligible.length === 0) continue;

          if (settings.voiceActivityEnabled && eligible.length >= settings.voiceMinMembers) {
            for (const member of eligible) {
              await this.engagement
                .recordVoiceMinutes({
                  guildId: guild.id,
                  userId: member.id,
                  minutes: 1,
                  intervalMinutes: settings.voiceIntervalMinutes,
                  rewardPoints: settings.voiceRewardPoints,
                })
                .catch((err: unknown) => {
                  logger.warn(
                    { err, guildId: guild.id, userId: member.id },
                    'Failed to record voice activity minute',
                  );
                });

              if (this.onVoiceMinute) {
                await this.onVoiceMinute(guild.id, member.id, 1).catch((err: unknown) => {
                  logger.debug(
                    { err, guildId: guild.id, userId: member.id },
                    'Failed recording weekly voice minute',
                  );
                });
              }
            }
          }

          if (this.onVoiceChannelTick && eligible.length >= 2) {
            const participants = eligible.map((member) => ({
              userId: member.id,
              streaming: Boolean(member.voice.streaming),
              selfVideo: Boolean(member.voice.selfVideo),
            }));
            await this.onVoiceChannelTick(guild.id, participants).catch((err: unknown) => {
              logger.debug({ err, guildId: guild.id }, 'Failed voice channel tick hook');
            });
          }

          if (settings.voiceHappyHourEnabled) {
            await this.processChannelHappyHour(
              guild,
              channel,
              settings,
              eligible.map((m) => m.id),
            );
          }
        }
      }
    } finally {
      this.tickInFlight = false;
    }
  }

  dispose(): void {
    if (this.alignTimer) {
      clearTimeout(this.alignTimer);
      this.alignTimer = null;
    }
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }

    for (const state of this.channels.values()) {
      if (state.active) {
        clearTimeout(state.active.timer);
        state.active = null;
      }
    }
    this.channels.clear();
    this.happyHourStartMessages.clear();

    for (const timer of this.deleteTimers) {
      clearTimeout(timer);
    }
    this.deleteTimers.clear();
  }
}
