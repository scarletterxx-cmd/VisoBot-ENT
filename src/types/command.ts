import type {
  AutocompleteInteraction,
  ChatInputCommandInteraction,
  ClientEvents,
  ContextMenuCommandBuilder,
  SlashCommandBuilder,
  SlashCommandOptionsOnlyBuilder,
  SlashCommandSubcommandsOnlyBuilder,
  UserContextMenuCommandInteraction,
} from 'discord.js';

export type AnySlashCommandBuilder =
  SlashCommandBuilder | SlashCommandOptionsOnlyBuilder | SlashCommandSubcommandsOnlyBuilder;

export interface SlashCommand {
  kind?: 'slash';
  data: AnySlashCommandBuilder;
  /** Cooldown duration in seconds (default: 3). */
  cooldown?: number;
  autocomplete?: (interaction: AutocompleteInteraction) => Promise<void>;
  execute: (interaction: ChatInputCommandInteraction) => Promise<void>;
}

export interface UserContextCommand {
  kind: 'user_context';
  data: ContextMenuCommandBuilder;
  cooldown?: number;
  execute: (interaction: UserContextMenuCommandInteraction) => Promise<void>;
}

export type AnyBotCommand = SlashCommand | UserContextCommand;

export interface BotEvent<K extends keyof ClientEvents = keyof ClientEvents> {
  name: K;
  once?: boolean;
  execute: (...args: ClientEvents[K]) => Promise<void> | void;
}
