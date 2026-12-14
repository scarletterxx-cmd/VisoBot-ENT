import {
  ContainerBuilder,
  escapeMarkdown,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  SlashCommandBuilder,
  TextDisplayBuilder,
  ThumbnailBuilder,
} from 'discord.js';
import type { VisoClient } from '../../client/VisoClient.js';
import { evaluateUserBadges } from '../../config/badges.js';
import type { SlashCommand } from '../../types/command.js';
import { buildInfoCard, buildProgressBar, UI_COLORS, v2Payload } from '../../utils/ui.js';

function sep(divider = true): SeparatorBuilder {
  return new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(divider);
}

export const rozetlerCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('rozetler')
    .setDescription('Senin veya bir üyenin kazandığı pasif başarım rozetlerini gösterir')
    .addUserOption((opt) =>
      opt.setName('kullanıcı').setDescription('Rozetleri görüntülenecek üye').setRequired(false),
    ),
  cooldown: 3,
  async execute(interaction) {
    if (!interaction.inGuild() || !interaction.guildId) {
      await interaction.reply(
        v2Payload(
          buildInfoCard({
            title: '⚠️ Sunucu Gerekli',
            description: 'Bu komut yalnızca sunucular içinde kullanılabilir.',
            color: UI_COLORS.rose,
          }),
          true,
        ),
      );
      return;
    }

    const target = interaction.options.getUser('kullanıcı') ?? interaction.user;
    if (target.bot) {
      await interaction.reply(
        v2Payload(
          buildInfoCard({
            title: '🤖 Rozet Bulunamadı',
            description: 'Botların başarım rozeti bulunmuyor.',
            color: UI_COLORS.rose,
          }),
          true,
        ),
      );
      return;
    }

    const client = interaction.client as VisoClient;
    const [profile, activePurchases, activeRoom] = await Promise.all([
      client.engagement.getProfile(interaction.guildId, target.id),
      client.shop.getActivePurchases(interaction.guildId, target.id),
      client.rooms.getRoomByOwner(interaction.guildId, target.id),
    ]);

    const summary = evaluateUserBadges({ profile, activePurchases, activeRoom });
    const bar = buildProgressBar(summary.unlocked.length, summary.all.length, 10);

    const unlockedText =
      summary.unlocked.length > 0
        ? summary.unlocked.map((b) => `> ${b.emoji} **${b.title}** — ${b.description}`).join('\n')
        : '> -# Henüz açılmış rozet yok — sohbet, ses ve günlük serilerle pasif olarak açılır!';

    const lockedText =
      summary.locked.length > 0
        ? summary.locked
            .map((b) => `> 🔒 **${b.title}** — ${b.description} *(\`${b.progressText}\`)*`)
            .join('\n')
        : '> 🎉 **Tüm rozetlerin kilidi açıldı!**';

    const card = new ContainerBuilder()
      .setAccentColor(summary.unlocked.length >= 6 ? UI_COLORS.gold : UI_COLORS.purple)
      .addSectionComponents(
        new SectionBuilder()
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
              [
                `## 🎖️ ${escapeMarkdown(target.displayName)} • Başarım Rozetleri`,
                `${bar}  \`${summary.unlocked.length}/${summary.all.length} Rozet Açıldı\``,
              ].join('\n'),
            ),
          )
          .setThumbnailAccessory(new ThumbnailBuilder().setURL(target.displayAvatarURL())),
      )
      .addSeparatorComponents(sep())
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(`**✨ Kazanılan Rozetler**\n${unlockedText}`),
      )
      .addSeparatorComponents(sep(false))
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(`**🔒 Sıradaki Hedefler**\n${lockedText}`),
      )
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          '-# Rozetler görev gerekmeden topluluk aktivitenle otomatik açılır ve `/profil` kartında görünür.',
        ),
      );

    await interaction.reply(v2Payload(card));
  },
};

export default rozetlerCommand;
