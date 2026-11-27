import { DEFAULT_MODEL, ollamaUrl, integerSetting, ollamaHeaders } from '../config.js';
import { WorkQueue } from './work-queue.js';
export const inferenceQueue = new WorkQueue({
  concurrency: integerSetting('LLM_CONCURRENCY', 1, 1, 8),
  maxPending: integerSetting('LLM_MAX_PENDING', 4, 0, 100),
  waitMs: 10000,
});
export const selectedModel = () =>
  process.env.VERCEL === '1' && (!ollamaUrl.startsWith('https://') || !process.env.OLLAMA_API_KEY)
    ? ''
    : (process.env.OLLAMA_MODEL ?? DEFAULT_MODEL);
export async function modelStatus() {
  const model = selectedModel();
  if (!model) return { model: DEFAULT_MODEL, enabled: false, available: false };
  try {
    const response = await fetch(`${ollamaUrl}/api/tags`, {
      headers: ollamaHeaders(),
      signal: AbortSignal.timeout(2500),
    });
    if (!response.ok) throw new Error('unavailable');
    const result = await response.json();
    const installed =
      result.models?.some((item) => item.name === model || item.model === model) || false;
    return { model, enabled: true, available: installed, runtime: true };
  } catch {
    return { model, enabled: true, available: false, runtime: false };
  }
}
