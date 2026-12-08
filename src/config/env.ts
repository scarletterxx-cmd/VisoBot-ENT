import 'dotenv/config';
import { parseEnv, type Env } from './envSchema.js';

export const env: Env = parseEnv(process.env);
