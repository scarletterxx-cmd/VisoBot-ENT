import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  rep_count INTEGER NOT NULL DEFAULT 0,
  viso_points INTEGER NOT NULL DEFAULT 0,
  streak_count INTEGER NOT NULL DEFAULT 0,
  best_streak INTEGER NOT NULL DEFAULT 0,
  last_daily_day TEXT,
  last_rep_given_at INTEGER,
  voice_minutes INTEGER NOT NULL DEFAULT 0,
  voice_progress_minutes INTEGER NOT NULL DEFAULT 0,
  rep_card_message TEXT,
  rep_card_image_url TEXT,
  rep_card_image_data TEXT,
  rep_card_color_hex TEXT,
  daily_reminder_opt_in INTEGER NOT NULL DEFAULT 0,
  last_daily_reminder_day TEXT,
  room_preset TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id)
);

CREATE TABLE IF NOT EXISTS rep_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  from_user_id TEXT NOT NULL,
  to_user_id TEXT NOT NULL,
  reason TEXT,
  tag TEXT,
  source TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rep_logs_target
  ON rep_logs (guild_id, to_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_rep_logs_pair
  ON rep_logs (guild_id, from_user_id, to_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS point_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  amount INTEGER NOT NULL,
  reason TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_point_transactions_user
  ON point_transactions (guild_id, user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS guild_settings (
  guild_id TEXT PRIMARY KEY,
  rep_giver_cooldown_ms INTEGER NOT NULL,
  rep_target_cooldown_ms INTEGER NOT NULL,
  rep_reward_points INTEGER NOT NULL,
  reply_rep_enabled INTEGER NOT NULL DEFAULT 1,
  rep_reaction_emoji TEXT NOT NULL DEFAULT '⭐',
  rep_log_channel_id TEXT,
  happy_hour_enabled INTEGER NOT NULL DEFAULT 1,
  voice_activity_enabled INTEGER NOT NULL DEFAULT 1,
  voice_interval_minutes INTEGER NOT NULL DEFAULT 15,
  voice_reward_points INTEGER NOT NULL DEFAULT 2,
  voice_min_members INTEGER NOT NULL DEFAULT 2,
  voice_happy_hour_enabled INTEGER NOT NULL DEFAULT 1,
  voice_happy_hour_trigger_users INTEGER NOT NULL DEFAULT 4,
  voice_happy_hour_chance_percent INTEGER NOT NULL DEFAULT 30,
  voice_happy_hour_reward_points INTEGER NOT NULL DEFAULT 5,
  voice_happy_hour_mention_users INTEGER NOT NULL DEFAULT 1,
  voice_announce_channel_id TEXT,
  room_category_id TEXT,
  room_min_rep INTEGER NOT NULL DEFAULT 10,
  room_price_1d INTEGER NOT NULL DEFAULT 10,
  room_price_7d INTEGER NOT NULL DEFAULT 60,
  room_price_30d INTEGER NOT NULL DEFAULT 200,
  room_info_channel_id TEXT,
  room_info_message_id TEXT,
  event_channel_id TEXT,
  event_role_id TEXT,
  guess_enabled INTEGER NOT NULL DEFAULT 1,
  auto_event_mode TEXT NOT NULL DEFAULT 'all',
  guess_min INTEGER NOT NULL DEFAULT 1,
  guess_max INTEGER NOT NULL DEFAULT 100,
  guess_reward_points INTEGER NOT NULL DEFAULT 10,
  guess_interval_ms INTEGER NOT NULL DEFAULT 1800000,
  main_chat_channel_id TEXT,
  shop_channel_id TEXT,
  shop_message_id TEXT,
  welcome_enabled INTEGER NOT NULL DEFAULT 1,
  welcome_channel_id TEXT,
  welcome_message TEXT,
  welcome_auto_role_id TEXT,
  boost_enabled INTEGER NOT NULL DEFAULT 1,
  boost_channel_id TEXT,
  boost_reward_points INTEGER NOT NULL DEFAULT 50,
  boost_message TEXT,
  starboard_enabled INTEGER NOT NULL DEFAULT 1,
  starboard_channel_id TEXT,
  starboard_threshold INTEGER NOT NULL DEFAULT 5,
  starboard_emoji TEXT NOT NULL DEFAULT '⭐',
  starboard_reward_points INTEGER NOT NULL DEFAULT 5,
  weekly_enabled INTEGER NOT NULL DEFAULT 1,
  weekly_channel_id TEXT,
  weekly_role_id TEXT,
  weekly_reward_points INTEGER NOT NULL DEFAULT 25,
  last_weekly_summary_week TEXT,
  audit_log_channel_id TEXT,
  shop_discount_percent INTEGER NOT NULL DEFAULT 0,
  shop_discount_category TEXT,
  shop_discount_ends_at INTEGER,
  event_quiet_hours_enabled INTEGER NOT NULL DEFAULT 1,
  event_quiet_start_hour INTEGER NOT NULL DEFAULT 0,
  event_quiet_end_hour INTEGER NOT NULL DEFAULT 8,
  event_require_activity INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS shop_items (
  guild_id TEXT NOT NULL,
  item_key TEXT NOT NULL,
  category TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  emoji TEXT NOT NULL,
  price INTEGER NOT NULL,
  duration_days INTEGER,
  role_id TEXT,
  perm_key TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, item_key)
);

CREATE TABLE IF NOT EXISTS user_purchases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  item_key TEXT NOT NULL,
  category TEXT NOT NULL,
  role_id TEXT,
  channel_id TEXT,
  perm_key TEXT,
  expires_at INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  auto_renew INTEGER NOT NULL DEFAULT 0,
  expiry_warned_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_user_purchases_active
  ON user_purchases (guild_id, user_id, active);

CREATE INDEX IF NOT EXISTS idx_user_purchases_expiry
  ON user_purchases (active, expires_at);

CREATE TABLE IF NOT EXISTS private_rooms (
  channel_id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  channel_name TEXT NOT NULL,
  user_limit INTEGER NOT NULL DEFAULT 0,
  is_locked INTEGER NOT NULL DEFAULT 0,
  is_hidden INTEGER NOT NULL DEFAULT 0,
  banned_user_ids TEXT NOT NULL DEFAULT '[]',
  allowed_user_ids TEXT NOT NULL DEFAULT '[]',
  moderator_user_ids TEXT NOT NULL DEFAULT '[]',
  control_message_id TEXT,
  expires_at INTEGER NOT NULL,
  expiry_warned INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (guild_id, owner_id)
);

CREATE INDEX IF NOT EXISTS idx_private_rooms_guild_expiry
  ON private_rooms (guild_id, expires_at ASC);

CREATE TABLE IF NOT EXISTS starboard_entries (
  guild_id TEXT NOT NULL,
  source_channel_id TEXT NOT NULL,
  source_message_id TEXT NOT NULL,
  starboard_message_id TEXT NOT NULL,
  author_id TEXT NOT NULL,
  star_count INTEGER NOT NULL DEFAULT 0,
  rewarded INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, source_message_id)
);

CREATE TABLE IF NOT EXISTS weekly_stats (
  guild_id TEXT NOT NULL,
  week_key TEXT NOT NULL,
  user_id TEXT NOT NULL,
  messages INTEGER NOT NULL DEFAULT 0,
  voice_minutes INTEGER NOT NULL DEFAULT 0,
  rep_count INTEGER NOT NULL DEFAULT 0,
  event_wins INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, week_key, user_id)
);

CREATE INDEX IF NOT EXISTS idx_weekly_stats_week
  ON weekly_stats (guild_id, week_key);

CREATE TABLE IF NOT EXISTS gazette_configs (
  guild_id TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 1,
  channel_id TEXT,
  mention_role_id TEXT,
  paper_name TEXT NOT NULL DEFAULT 'VisoGazete',
  subtitle TEXT NOT NULL DEFAULT 'Sunucunun Haftalık Magazin & Dedikodu Bülteni',
  accent_color_hex TEXT NOT NULL DEFAULT '#F59E0B',
  tone TEXT NOT NULL DEFAULT 'magazin',
  banner_url TEXT,
  footer_text TEXT,
  publish_weekday INTEGER NOT NULL DEFAULT 0,
  publish_hour INTEGER NOT NULL DEFAULT 20,
  reward_points INTEGER NOT NULL DEFAULT 15,
  mention_winners INTEGER NOT NULL DEFAULT 1,
  show_server_stats INTEGER NOT NULL DEFAULT 1,
  enabled_categories TEXT NOT NULL DEFAULT '[]',
  category_overrides TEXT NOT NULL DEFAULT '{}',
  custom_stories TEXT NOT NULL DEFAULT '[]',
  issue_number INTEGER NOT NULL DEFAULT 0,
  last_published_week TEXT,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS gazette_weekly_metrics (
  guild_id TEXT NOT NULL,
  week_key TEXT NOT NULL,
  user_id TEXT NOT NULL,
  messages INTEGER NOT NULL DEFAULT 0,
  total_chars INTEGER NOT NULL DEFAULT 0,
  night_messages INTEGER NOT NULL DEFAULT 0,
  night_voice_minutes INTEGER NOT NULL DEFAULT 0,
  longest_voice_session_minutes INTEGER NOT NULL DEFAULT 0,
  replies_received INTEGER NOT NULL DEFAULT 0,
  reactions_given INTEGER NOT NULL DEFAULT 0,
  starboard_count INTEGER NOT NULL DEFAULT 0,
  rep_count INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, week_key, user_id)
);

CREATE INDEX IF NOT EXISTS idx_gazette_metrics_week
  ON gazette_weekly_metrics (guild_id, week_key);

CREATE TABLE IF NOT EXISTS gazette_weekly_pairs (
  guild_id TEXT NOT NULL,
  week_key TEXT NOT NULL,
  user_a TEXT NOT NULL,
  user_b TEXT NOT NULL,
  reply_count INTEGER NOT NULL DEFAULT 0,
  rep_count INTEGER NOT NULL DEFAULT 0,
  score INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, week_key, user_a, user_b)
);

CREATE INDEX IF NOT EXISTS idx_gazette_pairs_week
  ON gazette_weekly_pairs (guild_id, week_key, score DESC);

CREATE TABLE IF NOT EXISTS gazette_editions (
  guild_id TEXT NOT NULL,
  issue_number INTEGER NOT NULL,
  week_key TEXT NOT NULL,
  paper_name TEXT NOT NULL,
  subtitle TEXT NOT NULL,
  accent_color_hex TEXT NOT NULL,
  tone TEXT NOT NULL,
  banner_url TEXT,
  footer_text TEXT,
  show_server_stats INTEGER NOT NULL DEFAULT 1,
  awards_json TEXT NOT NULL DEFAULT '[]',
  summary_json TEXT NOT NULL DEFAULT '{}',
  custom_stories_json TEXT NOT NULL DEFAULT '[]',
  published_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, issue_number)
);

CREATE TABLE IF NOT EXISTS blind_buddy_configs (
  guild_id TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 1,
  channel_id TEXT,
  reward_points INTEGER NOT NULL DEFAULT 40,
  pair_weekday INTEGER NOT NULL DEFAULT 1,
  pair_hour INTEGER NOT NULL DEFAULT 18,
  last_paired_week TEXT,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS blind_buddy_weeks (
  guild_id TEXT NOT NULL,
  week_key TEXT NOT NULL,
  signup_user_ids TEXT NOT NULL DEFAULT '[]',
  pairs_json TEXT NOT NULL DEFAULT '[]',
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, week_key)
);

CREATE TABLE IF NOT EXISTS vibe_check_configs (
  guild_id TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 1,
  channel_id TEXT,
  hour INTEGER NOT NULL DEFAULT 21,
  minute INTEGER NOT NULL DEFAULT 30,
  reward_points INTEGER NOT NULL DEFAULT 3,
  last_posted_day TEXT,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS vibe_check_days (
  guild_id TEXT NOT NULL,
  day_key TEXT NOT NULL,
  channel_id TEXT,
  message_id TEXT,
  votes_json TEXT NOT NULL DEFAULT '{}',
  rewarded_user_ids TEXT NOT NULL DEFAULT '[]',
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, day_key)
);

CREATE TABLE IF NOT EXISTS wordle_configs (
  guild_id TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 1,
  channel_id TEXT,
  post_hour INTEGER NOT NULL DEFAULT 9,
  base_reward_points INTEGER NOT NULL DEFAULT 10,
  last_posted_day TEXT,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS wordle_plays (
  guild_id TEXT NOT NULL,
  day_key TEXT NOT NULL,
  user_id TEXT NOT NULL,
  guesses_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'playing',
  attempts INTEGER NOT NULL DEFAULT 0,
  reward_points INTEGER NOT NULL DEFAULT 0,
  shared INTEGER NOT NULL DEFAULT 0,
  started_at INTEGER NOT NULL,
  finished_at INTEGER,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, day_key, user_id)
);

CREATE INDEX IF NOT EXISTS idx_wordle_plays_day
  ON wordle_plays (guild_id, day_key, status, attempts ASC, finished_at ASC);

CREATE INDEX IF NOT EXISTS idx_wordle_plays_user
  ON wordle_plays (guild_id, user_id, day_key DESC);
`;

function ensureColumn(db: DatabaseSync, table: string, column: string, definition: string): void {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!columns.some((col) => col.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
  }
}

/**
 * Opens an SQLite database (or `:memory:` for tests) and ensures all schema tables exist.
 */
export function createDatabase(dbPath: string): DatabaseSync {
  if (dbPath !== ':memory:') {
    mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA_SQL);

  // Safe migrations for existing databases
  ensureColumn(db, 'rep_logs', 'tag', 'TEXT');
  ensureColumn(db, 'users', 'voice_minutes', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'users', 'voice_progress_minutes', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'users', 'rep_card_message', 'TEXT');
  ensureColumn(db, 'users', 'rep_card_image_url', 'TEXT');
  ensureColumn(db, 'users', 'rep_card_image_data', 'TEXT');
  ensureColumn(db, 'guild_settings', 'happy_hour_enabled', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(db, 'guild_settings', 'voice_activity_enabled', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(db, 'guild_settings', 'voice_interval_minutes', 'INTEGER NOT NULL DEFAULT 15');
  ensureColumn(db, 'guild_settings', 'voice_reward_points', 'INTEGER NOT NULL DEFAULT 2');
  ensureColumn(db, 'guild_settings', 'voice_min_members', 'INTEGER NOT NULL DEFAULT 2');
  ensureColumn(db, 'guild_settings', 'voice_happy_hour_enabled', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(
    db,
    'guild_settings',
    'voice_happy_hour_trigger_users',
    'INTEGER NOT NULL DEFAULT 4',
  );
  ensureColumn(
    db,
    'guild_settings',
    'voice_happy_hour_chance_percent',
    'INTEGER NOT NULL DEFAULT 30',
  );
  ensureColumn(
    db,
    'guild_settings',
    'voice_happy_hour_reward_points',
    'INTEGER NOT NULL DEFAULT 5',
  );
  ensureColumn(
    db,
    'guild_settings',
    'voice_happy_hour_mention_users',
    'INTEGER NOT NULL DEFAULT 1',
  );
  ensureColumn(db, 'guild_settings', 'voice_announce_channel_id', 'TEXT');
  ensureColumn(db, 'guild_settings', 'room_category_id', 'TEXT');
  ensureColumn(db, 'guild_settings', 'room_min_rep', 'INTEGER NOT NULL DEFAULT 10');
  ensureColumn(db, 'guild_settings', 'room_price_1d', 'INTEGER NOT NULL DEFAULT 10');
  ensureColumn(db, 'guild_settings', 'room_price_7d', 'INTEGER NOT NULL DEFAULT 60');
  ensureColumn(db, 'guild_settings', 'room_price_30d', 'INTEGER NOT NULL DEFAULT 200');
  ensureColumn(db, 'guild_settings', 'room_info_channel_id', 'TEXT');
  ensureColumn(db, 'guild_settings', 'room_info_message_id', 'TEXT');
  ensureColumn(db, 'guild_settings', 'event_channel_id', 'TEXT');
  ensureColumn(db, 'guild_settings', 'event_role_id', 'TEXT');
  ensureColumn(db, 'guild_settings', 'guess_enabled', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(db, 'guild_settings', 'auto_event_mode', "TEXT NOT NULL DEFAULT 'all'");
  ensureColumn(db, 'guild_settings', 'guess_min', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(db, 'guild_settings', 'guess_max', 'INTEGER NOT NULL DEFAULT 100');
  ensureColumn(db, 'guild_settings', 'guess_reward_points', 'INTEGER NOT NULL DEFAULT 10');
  ensureColumn(db, 'guild_settings', 'guess_interval_ms', 'INTEGER NOT NULL DEFAULT 1800000');
  ensureColumn(db, 'guild_settings', 'main_chat_channel_id', 'TEXT');
  ensureColumn(db, 'guild_settings', 'shop_channel_id', 'TEXT');
  ensureColumn(db, 'guild_settings', 'shop_message_id', 'TEXT');
  ensureColumn(db, 'guild_settings', 'welcome_enabled', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(db, 'guild_settings', 'welcome_channel_id', 'TEXT');
  ensureColumn(db, 'guild_settings', 'welcome_message', 'TEXT');
  ensureColumn(db, 'guild_settings', 'welcome_auto_role_id', 'TEXT');
  ensureColumn(db, 'guild_settings', 'boost_enabled', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(db, 'guild_settings', 'boost_channel_id', 'TEXT');
  ensureColumn(db, 'guild_settings', 'boost_reward_points', 'INTEGER NOT NULL DEFAULT 50');
  ensureColumn(db, 'guild_settings', 'boost_message', 'TEXT');
  ensureColumn(db, 'guild_settings', 'starboard_enabled', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(db, 'guild_settings', 'starboard_channel_id', 'TEXT');
  ensureColumn(db, 'guild_settings', 'starboard_threshold', 'INTEGER NOT NULL DEFAULT 5');
  ensureColumn(db, 'guild_settings', 'starboard_emoji', "TEXT NOT NULL DEFAULT '⭐'");
  ensureColumn(db, 'guild_settings', 'starboard_reward_points', 'INTEGER NOT NULL DEFAULT 5');
  ensureColumn(db, 'guild_settings', 'weekly_enabled', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(db, 'guild_settings', 'weekly_channel_id', 'TEXT');
  ensureColumn(db, 'guild_settings', 'weekly_role_id', 'TEXT');
  ensureColumn(db, 'guild_settings', 'weekly_reward_points', 'INTEGER NOT NULL DEFAULT 25');
  ensureColumn(db, 'guild_settings', 'last_weekly_summary_week', 'TEXT');
  ensureColumn(db, 'private_rooms', 'moderator_user_ids', "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, 'private_rooms', 'expiry_warned', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'users', 'rep_card_color_hex', 'TEXT');
  ensureColumn(db, 'users', 'daily_reminder_opt_in', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'users', 'last_daily_reminder_day', 'TEXT');
  ensureColumn(db, 'users', 'room_preset', 'TEXT');
  ensureColumn(db, 'user_purchases', 'auto_renew', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'user_purchases', 'expiry_warned_at', 'INTEGER');
  ensureColumn(db, 'guild_settings', 'audit_log_channel_id', 'TEXT');
  ensureColumn(db, 'guild_settings', 'shop_discount_percent', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'guild_settings', 'shop_discount_category', 'TEXT');
  ensureColumn(db, 'guild_settings', 'shop_discount_ends_at', 'INTEGER');
  ensureColumn(db, 'guild_settings', 'event_quiet_hours_enabled', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(db, 'guild_settings', 'event_quiet_start_hour', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'guild_settings', 'event_quiet_end_hour', 'INTEGER NOT NULL DEFAULT 8');
  ensureColumn(db, 'guild_settings', 'event_require_activity', 'INTEGER NOT NULL DEFAULT 1');

  return db;
}
