import { SlashCommandBuilder } from 'discord.js';
import type { SlashCommand } from '../../types/command.js';
import { buildInfoCard, UI_COLORS, v2Payload } from '../../utils/ui.js';

export const pingCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('ping')
    .setDescription('Botun yanıt süresini ve Discord WebSocket gecikmesini ölçer'),
  cooldown: 3,
  async execute(interaction) {
    const measuringCard = buildInfoCard({
      title: '📡 Gecikme Ölçülüyor...',
      description: 'Discord API ve WebSocket bağlantısı kontrol ediliyor.',
      color: UI_COLORS.brand,
    });

    const sent = await interaction.reply({
      ...v2Payload(measuringCard),
      withResponse: true,
    });

    const replyTimestamp = sent.resource?.message?.createdTimestamp ?? Date.now();
    const roundtrip = Math.max(0, replyTimestamp - interaction.createdTimestamp);
    const wsPing = Math.max(0, Math.round(interaction.client.ws.ping));

    const resultCard = buildInfoCard({
      title: '🏓 Pong!',
      description: [
        `> ⚡ **Roundtrip Gecikmesi:** \`${roundtrip} ms\``,
        `> 🌐 **WebSocket Gecikmesi:** \`${wsPing} ms\``,
      ].join('\n'),
      color: UI_COLORS.emerald,
      footer: 'VisoBot Entertainment • Bağlantı Sağlıklı',
    });

    await interaction.editReply({ components: [resultCard] });
  },
};

export default pingCommand;
