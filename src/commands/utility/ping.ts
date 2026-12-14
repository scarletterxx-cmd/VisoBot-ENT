import { SlashCommandBuilder } from 'discord.js';
import type { VisoClient } from '../../client/VisoClient.js';
import type { SlashCommand } from '../../types/command.js';
import { formatDurationTr } from '../../utils/time.js';
import { buildInfoCard, UI_COLORS, v2Payload } from '../../utils/ui.js';

export const pingCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('ping')
    .setDescription('Botun yanıt süresini, çalışma süresini ve anlık sistem durumunu ölçer'),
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

    const client = interaction.client as VisoClient;
    const replyTimestamp = sent.resource?.message?.createdTimestamp ?? Date.now();
    const roundtrip = Math.max(0, replyTimestamp - interaction.createdTimestamp);
    const wsPing = Math.max(0, Math.round(client.ws.ping));
    const uptimeText = formatDurationTr(client.uptime ?? 1000);
    const ramMb = (process.memoryUsage().rss / (1024 * 1024)).toFixed(1);
    const activeRooms = (await client.rooms.getAllRooms().catch(() => [])).length;

    const resultCard = buildInfoCard({
      title: '🏓 Pong! • Sistem Durumu',
      description: [
        `> ⚡ **Roundtrip:** \`${roundtrip} ms\`  •  🌐 **WebSocket:** \`${wsPing} ms\``,
        `> ⏱️ **Çalışma Süresi:** \`${uptimeText}\`  •  💾 **RAM:** \`${ramMb} MB\``,
        `> 🎙️ **Aktif Loca:** \`${activeRooms}\`  •  📦 **Komut:** \`${client.commands.size}\``,
      ].join('\n'),
      color: UI_COLORS.emerald,
      footer: 'VisoBot Entertainment • Bağlantı Sağlıklı • /yardım',
    });

    await interaction.editReply({ components: [resultCard] });
  },
};

export default pingCommand;
