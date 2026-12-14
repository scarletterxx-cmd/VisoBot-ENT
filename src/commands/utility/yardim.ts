import { PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import type { SlashCommand } from '../../types/command.js';
import { buildHelpCard, type HelpTab } from '../../utils/helpUi.js';
import { v2Payload } from '../../utils/ui.js';

export const yardimCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('yardım')
    .setDescription('VisoBot tüm komutları, kazanç rehberi ve kurulum durumunu gösterir')
    .addStringOption((opt) =>
      opt
        .setName('kategori')
        .setDescription('Doğrudan açılacak yardım sekmesi')
        .addChoices(
          { name: '💎 Ekonomi & Rep', value: 'economy' },
          { name: '🎙️ Localar & Ses', value: 'rooms' },
          { name: '🛒 Mağaza & Özel Rol', value: 'shop' },
          { name: '🎪 Etkinlik & Sosyal', value: 'social' },
          { name: '⚙️ Yönetici', value: 'admin' },
        )
        .setRequired(false),
    ),
  cooldown: 3,
  async execute(interaction) {
    const activeTab = (interaction.options.getString('kategori') ?? 'economy') as HelpTab;
    const isAdmin = Boolean(interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild));

    const card = buildHelpCard({
      activeTab,
      ...(interaction.guild?.name ? { guildName: interaction.guild.name } : {}),
      isAdmin,
    });

    await interaction.reply(v2Payload(card, true));
  },
};

export default yardimCommand;
