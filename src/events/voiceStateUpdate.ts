import { Events } from 'discord.js';
import type { VisoClient } from '../client/VisoClient.js';
import type { BotEvent } from '../types/command.js';

export const voiceStateUpdateEvent: BotEvent<Events.VoiceStateUpdate> = {
  name: Events.VoiceStateUpdate,
  async execute(oldState, newState) {
    const client = newState.client as VisoClient;
    await Promise.all([
      client.voiceActivity.handleVoiceStateUpdate(oldState, newState),
      client.gazette.handleVoiceStateUpdate(oldState, newState),
    ]);
  },
};

export default voiceStateUpdateEvent;
