import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
  ThumbnailBuilder,
} from 'discord.js';
import { ECONOMY_CONFIG } from '../config/economy.js';
import type { GuildSettings } from '../services/engagementService.js';
import { UI_COLORS } from './ui.js';

const BOOST_PINK = 0xf47fff;

function sep(divider = true): SeparatorBuilder {
  return new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(divider);
}

export function formatWelcomeTemplate(
  template: string,
  vars: {
    userId: string;
    serverName: string;
    memberCount: number;
    points?: number;
    boostCount?: number;
  },
): string {
  return template
    .replaceAll('{user}', `<@${vars.userId}>`)
    .replaceAll('{server}', vars.serverName)
    .replaceAll('{memberCount}', String(vars.memberCount))
    .replaceAll('{points}', String(vars.points ?? 0))
    .replaceAll('{boostCount}', String(vars.boostCount ?? 0));
}

export function buildWelcomeCard(params: {
  userId: string;
  displayName: string;
  avatarUrl: string;
  serverName: string;
  memberCount: number;
  accountCreatedAtMs: number;
  messageTemplate: string | null;
  autoRoleId?: string | null;
  isTest?: boolean;
}): ContainerBuilder {
  const createdUnix = Math.floor(params.accountCreatedAtMs / 1000);
  const template = params.messageTemplate ?? ECONOMY_CONFIG.welcome.defaultWelcomeMessage;
  const formattedBody = formatWelcomeTemplate(template, {
    userId: params.userId,
    serverName: params.serverName,
    memberCount: params.memberCount,
  });

  const infoLines = [
    `> 👥 **Üye Sırası:** \`#${params.memberCount}\``,
    `> 📅 **Hesap Oluşturma:** <t:${createdUnix}:R>`,
  ];
  if (params.autoRoleId) {
    infoLines.push(`> 🎭 **Verilen Rol:** <@&${params.autoRoleId}>`);
  }

  return new ContainerBuilder()
    .setAccentColor(UI_COLORS.emerald)
    .addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            [`## 👋 Hoş Geldin, ${params.displayName}!`, formattedBody].join('\n'),
          ),
        )
        .setThumbnailAccessory(new ThumbnailBuilder().setURL(params.avatarUrl)),
    )
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(infoLines.join('\n')))
    .addSeparatorComponents(sep(false))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        params.isTest
          ? '-# 🧪 Bu bir Hoş Geldin kartı önizlemesidir.'
          : '-# `/günlük`, `/profil` ve `/mağaza` komutlarıyla topluluğa hemen katılabilirsin!',
      ),
    );
}

export function buildBoostCard(params: {
  userId: string;
  displayName: string;
  avatarUrl: string;
  serverName: string;
  memberCount: number;
  boostCount: number;
  rewardPoints: number;
  totalVisoPoints: number;
  messageTemplate: string | null;
  isTest?: boolean;
}): ContainerBuilder {
  const template = params.messageTemplate ?? ECONOMY_CONFIG.welcome.defaultBoostMessage;
  const formattedBody = formatWelcomeTemplate(template, {
    userId: params.userId,
    serverName: params.serverName,
    memberCount: params.memberCount,
    points: params.rewardPoints,
    boostCount: params.boostCount,
  });

  const rewardLines = [
    `> 💎 **Boost Hediyesi:** \`+${params.rewardPoints} ${ECONOMY_CONFIG.currencyName}\``,
    `> 💰 **Güncel Bakiye:** \`${params.totalVisoPoints} ${ECONOMY_CONFIG.currencyName}\``,
    `> ✨ **Toplam Sunucu Boostu:** \`${params.boostCount}\``,
  ];

  return new ContainerBuilder()
    .setAccentColor(BOOST_PINK)
    .addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            [`## 🚀 Sunucuya Boost Basıldı!`, formattedBody].join('\n'),
          ),
        )
        .setThumbnailAccessory(new ThumbnailBuilder().setURL(params.avatarUrl)),
    )
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(rewardLines.join('\n')))
    .addSeparatorComponents(sep(false))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        params.isTest
          ? '-# 🧪 Bu bir Boost Ödülü kartı önizlemesidir (puan eklenmedi).'
          : '-# Sunucuyu desteklediğin için çok teşekkürler!',
      ),
    );
}

export function buildWelcomeConfigCard(settings: GuildSettings): ContainerBuilder {
  const welcomeChannelText = settings.welcomeChannelId
    ? `<#${settings.welcomeChannelId}>`
    : '`Ayarlı değil`';
  const autoRoleText = settings.welcomeAutoRoleId
    ? `<@&${settings.welcomeAutoRoleId}>`
    : '`Ayarlı değil`';
  const boostChannelText = settings.boostChannelId
    ? `<#${settings.boostChannelId}>`
    : settings.welcomeChannelId
      ? `<#${settings.welcomeChannelId}> *(Hoş Geldin kanalı)*`
      : '`Ayarlı değil`';

  return new ContainerBuilder()
    .setAccentColor(BOOST_PINK)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `## 👋 Hoş Geldin & 🚀 Boost Ayarları`,
          `Yeni üye karşılama ve sunucu Boost ödül yapılandırması:`,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `> 👋 **Hoş Geldin Sistemi:** ${settings.welcomeEnabled ? '✅ Açık' : '❌ Kapalı'}`,
          `> 📢 **Hoş Geldin Kanalı:** ${welcomeChannelText}`,
          `> 🎭 **Otomatik Rol:** ${autoRoleText}`,
          `> 🚀 **Boost Ödül Sistemi:** ${settings.boostEnabled ? '✅ Açık' : '❌ Kapalı'}`,
          `> 📣 **Boost Duyuru Kanalı:** ${boostChannelText}`,
          `> 💎 **Boost Ödülü:** \`+${settings.boostRewardPoints} ${ECONOMY_CONFIG.currencyName}\``,
        ].join('\n'),
      ),
    )
    .addSeparatorComponents(sep(false))
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId('hosgeldinayar:toggle_welcome')
          .setLabel(settings.welcomeEnabled ? 'Hoş Geldin: Açık' : 'Hoş Geldin: Kapalı')
          .setEmoji('👋')
          .setStyle(settings.welcomeEnabled ? ButtonStyle.Success : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId('hosgeldinayar:toggle_boost')
          .setLabel(settings.boostEnabled ? 'Boost Ödülü: Açık' : 'Boost Ödülü: Kapalı')
          .setEmoji('🚀')
          .setStyle(settings.boostEnabled ? ButtonStyle.Success : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId('hosgeldinayar:test_welcome')
          .setLabel('Hoş Geldin Önizle')
          .setEmoji('🧪')
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId('hosgeldinayar:test_boost')
          .setLabel('Boost Önizle')
          .setEmoji('🧪')
          .setStyle(ButtonStyle.Primary),
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '-# Ayarlar için `/hoşgeldin-ayar hoşgeldin`, `/hoşgeldin-ayar boost` ve önizleme için `/hoşgeldin-ayar test` kullanabilirsin.',
      ),
    );
}
