import { access, mkdtemp, writeFile, rm, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { WorkQueue } from './work-queue.js';
import { validateTranscript } from './voice-text.js';
import { MAX_AUDIO_BYTES } from '../../shared/voice-limits.js';
import { projectRoot, backendRoot, runtimeDataRoot } from '../paths.js';

const execute = promisify(execFile);
const root = projectRoot;
const python = join(
  root,
  '.venv',
  process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python',
);
const script = join(backendRoot, 'voice/transcribe.py');
const setupMessage =
  'Дуу танихыг тохируулаагүй байна. Терминалд npm run setup:voice ажиллуулаад хуудсаа шинэчилнэ үү.';
const fail = (message, status) => Object.assign(new Error(message), { status });
let processing = false;
const remoteQueue = new WorkQueue({ concurrency: 1, maxPending: 4 });
const voiceUrl = process.env.VOICE_SERVICE_URL?.replace(/\/$/, '');
const workerHeaders = () =>
  process.env.VOICE_SERVICE_TOKEN
    ? { Authorization: `Bearer ${process.env.VOICE_SERVICE_TOKEN}` }
    : {};

export async function voiceStatus() {
  if (voiceUrl) {
    try {
      if (
        process.env.VERCEL === '1' &&
        (!voiceUrl.startsWith('https://') || !process.env.VOICE_SERVICE_TOKEN)
      )
        throw new Error('Voice worker configuration missing');
      const response = await fetch(`${voiceUrl}/health`, {
        headers: workerHeaders(),
        signal: AbortSignal.timeout(2500),
      });
      const health = await response.json();
      const ready =
        response.ok && health.ready === true && health.language === 'mn' && health.version === 2;
      return {
        ready,
        engine: 'local-whisper',
        language: 'mn',
        maxSeconds: 60,
        ...(!ready
          ? {
              message: 'Дуу таних worker-ийг шинэ Mongolian загвартай хувилбараар дахин асаана уу.',
            }
          : {}),
      };
    } catch {
      return {
        ready: false,
        engine: 'local-whisper',
        language: 'mn',
        maxSeconds: 60,
        message: 'Дуу таних локал сервертэй холбогдсонгүй.',
      };
    }
  }
  if (process.env.VERCEL === '1')
    return {
      ready: false,
      engine: 'remote-whisper',
      language: 'mn',
      maxSeconds: 60,
      message: 'Дуу таних үйлчилгээ түр бэлэн биш байна. Бичгээр оруулж болно.',
    };
  try {
    await access(python);
    const [manifestText, settingsText] = await Promise.all([
      readFile(join(runtimeDataRoot, 'whisper-model/.ready'), 'utf8'),
      readFile(join(backendRoot, 'voice/model.json'), 'utf8'),
    ]);
    let manifest;
    try {
      manifest = JSON.parse(manifestText);
    } catch {
      manifest = {};
    }
    const settings = JSON.parse(settingsText);
    const ready = ['version', 'source', 'revision', 'language'].every(
      (key) => manifest[key] === settings[key],
    );
    return {
      ready,
      engine: 'local-whisper',
      language: 'mn',
      maxSeconds: 60,
      ...(!ready
        ? {
            upgradeRecommended: true,
            message:
              'Монгол хэлний дуу таних загварыг шинэчлэх шаардлагатай. npm run setup:voice ажиллуулаарай.',
          }
        : { model: manifest.source }),
    };
  } catch {
    return {
      ready: false,
      engine: 'local-whisper',
      language: 'mn',
      maxSeconds: 60,
      message: setupMessage,
    };
  }
}

export async function transcribeAudio(audio) {
  if (
    process.env.VERCEL === '1' &&
    (!voiceUrl?.startsWith('https://') || !process.env.VOICE_SERVICE_TOKEN)
  )
    throw fail('Дуу таних үйлчилгээ түр бэлэн биш байна.', 503);
  if (voiceUrl)
    return remoteQueue.run(async () => {
      const response = await fetch(`${voiceUrl}/transcribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream', ...workerHeaders() },
        body: audio,
        signal: AbortSignal.timeout(180000),
      });
      const result = await response.json();
      if (!response.ok)
        throw fail(
          result.error || 'Дууг таньж чадсангүй.',
          response.status === 429 ? 429 : response.status === 422 ? 422 : 503,
        );
      if (typeof result.text !== 'string' || !result.text.trim())
        throw fail('Яриа сонсогдсонгүй. Дахин хэлээрэй.', 422);
      return validateTranscript(result);
    });
  const status = await voiceStatus();
  if (!status.ready) throw fail(status.message || setupMessage, 503);
  if (processing) throw fail('Өмнөх бичлэгийг таньж байна. Түр хүлээгээд дахин оролдоорой.', 429);
  processing = true;
  let directory;
  try {
    directory = await mkdtemp(join(tmpdir(), 'tuluu-voice-'));
    const path = join(directory, 'recording.audio');
    await writeFile(path, audio, { mode: 0o600 });
    const { stdout } = await execute(python, [script, path], {
      timeout: 180000,
      maxBuffer: 100000,
      env: { ...process.env, HF_HUB_OFFLINE: '1', PYTHONIOENCODING: 'utf-8' },
    });
    const result = JSON.parse(stdout);
    if (result.error) throw fail(result.error, 422);
    if (typeof result.text !== 'string' || !result.text.trim())
      throw fail('Яриа сонсогдсонгүй. Микрофондоо ойрхон дахин хэлээрэй.', 422);
    return validateTranscript(result);
  } catch (error) {
    if (error.status) throw error;
    console.error('Local transcription failed:', error.message);
    throw fail(
      error.killed
        ? 'Дуу таних хугацаа хэтэрлээ. Богино бичлэгээр дахин оролдоорой.'
        : 'Дууг таньж чадсангүй. npm run setup:voice тохиргоог шалгаад дахин оролдоорой.',
      503,
    );
  } finally {
    processing = false;
    if (directory) await rm(directory, { recursive: true, force: true });
  }
}

export async function readAudio(req) {
  const type = (req.headers['content-type'] || '').split(';')[0].trim();
  if (!['audio/webm', 'audio/mp4', 'audio/ogg', 'audio/wav', 'audio/x-wav'].includes(type))
    throw fail('Аудио формат дэмжигдэхгүй байна.', 415);
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_AUDIO_BYTES) throw fail('Бичлэгийн хэмжээ 4 MB-аас хэтэрлээ.', 413);
    chunks.push(chunk);
  }
  if (!size) throw fail('Бичлэг хоосон байна.', 400);
  return Buffer.concat(chunks);
}
