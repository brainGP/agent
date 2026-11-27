import { join } from 'node:path';
import { projectRoot } from './paths.js';
try {
  process.loadEnvFile(join(projectRoot, '.env'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
export function integerSetting(name, fallback, min, max) {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isInteger(value) || value < min || value > max)
    throw new Error(`${name} must be an integer between ${min} and ${max}.`);
  return value;
}
export const DEFAULT_MODEL = 'qwen3.5:2b';
export const ollamaUrl = (
  process.env.OLLAMA_URL || (process.env.VERCEL === '1' ? '' : 'http://127.0.0.1:11434')
).replace(/\/$/, '');
if (ollamaUrl && !/^https?:\/\//.test(ollamaUrl))
  throw new Error('OLLAMA_URL must be an HTTP(S) URL.');
export const ollamaHeaders = () =>
  process.env.OLLAMA_API_KEY ? { Authorization: `Bearer ${process.env.OLLAMA_API_KEY}` } : {};
