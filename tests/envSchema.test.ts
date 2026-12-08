import { describe, expect, it } from 'vitest';
import { parseEnv } from '../src/config/envSchema.js';

describe('parseEnv', () => {
  it('parses valid required environment variables with defaults', () => {
    const parsed = parseEnv({
      DISCORD_TOKEN: 'token-123',
      DISCORD_CLIENT_ID: 'client-456',
      DISCORD_GUILD_ID: '   ',
    });

    expect(parsed.DISCORD_TOKEN).toBe('token-123');
    expect(parsed.DISCORD_CLIENT_ID).toBe('client-456');
    expect(parsed.DISCORD_GUILD_ID).toBeUndefined();
    expect(parsed.NODE_ENV).toBe('development');
    expect(parsed.LOG_LEVEL).toBe('info');
  });

  it('throws descriptive error when required variables are missing', () => {
    expect(() => parseEnv({})).toThrow(/DISCORD_TOKEN/);
  });
});
