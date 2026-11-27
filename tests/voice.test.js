import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { readAudio } from '../backend/services/voice.js';
import { createVoiceInput, createSpeechActivity } from '../frontend/src/lib/voice.js';
import { validateTranscript } from '../backend/services/voice-text.js';
import { access } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

test('audio uploads validate format, emptiness, and size', async () => {
  const request = (chunks, type) =>
    Object.assign(Readable.from(chunks), { headers: { 'content-type': type } });
  assert.equal(
    (await readAudio(request([Buffer.from('audio')], 'audio/webm;codecs=opus'))).toString(),
    'audio',
  );
  await assert.rejects(readAudio(request([], 'audio/webm')), (e) => e.status === 400);
  await assert.rejects(
    readAudio(request([Buffer.from('{}')], 'application/json')),
    (e) => e.status === 415,
  );
  await assert.rejects(
    readAudio(request([Buffer.alloc(5 * 1024 * 1024 + 1)], 'audio/webm')),
    (e) => e.status === 413,
  );
  await assert.rejects(
    readAudio(request([Buffer.alloc(4 * 1024 * 1024 + 1)], 'audio/webm')),
    (e) => e.status === 413,
  );
});

function browserMocks(fetchHandler) {
  const originals = new Map();
  let recorder;
  let stopped = 0;
  let requested = 0;
  const values = {
    window: { addEventListener() {}, removeEventListener() {} },
    navigator: {
      mediaDevices: {
        async getUserMedia() {
          requested++;
          return {
            getTracks: () => [
              {
                stop() {
                  stopped++;
                },
              },
            ],
          };
        },
      },
    },
    MediaRecorder: class {
      static isTypeSupported(type) {
        return type === 'audio/webm;codecs=opus';
      }
      constructor(_stream, options) {
        recorder = this;
        this.mimeType = options.mimeType;
        this.state = 'inactive';
      }
      start() {
        this.state = 'recording';
      }
      stop() {
        this.state = 'inactive';
        this.ondataavailable({ data: new Blob(['recorded audio'], { type: this.mimeType }) });
        this.completion = this.onstop();
      }
    },
    fetch: fetchHandler,
  };
  values.window.MediaRecorder = values.MediaRecorder;
  for (const [key, value] of Object.entries(values)) {
    originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  return {
    get recorder() {
      return recorder;
    },
    get stopped() {
      return stopped;
    },
    get requested() {
      return requested;
    },
    restore() {
      for (const [key, descriptor] of originals) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else delete globalThis[key];
      }
    },
  };
}

test('local voice records audio, posts to our backend, and returns Mongolian text', async () => {
  const calls = [];
  const busy = [];
  const errors = [];
  const transcripts = [];
  const mocks = browserMocks(async (url, options) => {
    calls.push({ url, options });
    return {
      ok: true,
      json: async () =>
        url.endsWith('/status') ? { ready: true } : { text: 'Ном унших нэг цаг', language: 'mn' },
    };
  });
  try {
    const voice = createVoiceInput({
      onBusy: (v) => busy.push(v),
      onRecording() {},
      onStatus() {},
      onError: (e) => errors.push(e),
      onTranscript: (t) => transcripts.push(t),
    });
    await voice.toggle();
    assert.equal(mocks.recorder.state, 'recording');
    assert.equal(transcripts.length, 0);
    await voice.toggle();
    await mocks.recorder.completion;
    assert.equal(mocks.stopped, 1);
    assert.deepEqual(errors, []);
    assert.deepEqual(transcripts, ['Ном унших нэг цаг']);
    assert.equal(calls[1].url, '/api/voice/transcribe');
    assert.equal(calls[1].options.method, 'POST');
    assert(calls[1].options.body instanceof Blob);
    assert.equal(busy.at(-1), false);
  } finally {
    mocks.restore();
  }
});

test('missing local model explains setup without opening the microphone', async () => {
  const errors = [];
  const busy = [];
  const mocks = browserMocks(async () => ({
    ok: true,
    json: async () => ({ ready: false, message: 'npm run setup:voice' }),
  }));
  try {
    const voice = createVoiceInput({
      onBusy: (v) => busy.push(v),
      onRecording() {},
      onStatus() {},
      onError: (e) => errors.push(e),
      onTranscript() {
        assert.fail('No transcript expected');
      },
    });
    await voice.toggle();
    assert.equal(mocks.requested, 0);
    assert.deepEqual(errors, ['npm run setup:voice']);
    assert.equal(busy.at(-1), false);
  } finally {
    mocks.restore();
  }
});

test('transcription failure releases microphone and leaves composer usable', async () => {
  const errors = [];
  const busy = [];
  const mocks = browserMocks(async (url) => ({
    ok: url.endsWith('/status'),
    json: async () =>
      url.endsWith('/status') ? { ready: true } : { error: 'Дууг таньж чадсангүй.' },
  }));
  try {
    const voice = createVoiceInput({
      onBusy: (v) => busy.push(v),
      onRecording() {},
      onStatus() {},
      onError: (e) => errors.push(e),
      onTranscript() {
        assert.fail('No transcript expected');
      },
    });
    await voice.toggle();
    await voice.toggle();
    await mocks.recorder.completion;
    assert.equal(mocks.stopped, 1);
    assert.deepEqual(errors, ['Дууг таньж чадсангүй.']);
    assert.equal(busy.at(-1), false);
  } finally {
    mocks.restore();
  }
});

test('speech endpoint tolerates brief pauses, ignores clicks, and finishes prolonged silence', () => {
  const detect = createSpeechActivity(0);
  assert.equal(detect(0.1, 100).heardSpeech, false);
  assert.equal(detect(0, 150).heardSpeech, false); // a click is not a spoken command
  assert.equal(detect(0.05, 1000).heardSpeech, false);
  assert.equal(detect(0.05, 1250).heardSpeech, true);
  assert.equal(detect(0, 2200).stop, null); // normal thinking pause
  assert.equal(detect(0.03, 2300).stop, null); // resumed speech extends the turn
  assert.equal(detect(0, 3750).stop, null);
  assert.equal(detect(0, 3800).stop, 'silence');
  const empty = createSpeechActivity(0);
  assert.equal(empty(0.001, 7999).stop, null);
  assert.equal(empty(0.001, 8000).stop, 'empty');
});

test('microphone levels follow speech volume and release Web Audio when recording stops', async (t) => {
  const env = browserMocks(async (url) => ({
    ok: true,
    json: async () => (url.endsWith('/status') ? { ready: true } : { text: 'Ном унших' }),
  }));
  let amplitude = 0,
    now = 0,
    nextFrame,
    cancelled = 0,
    closed = 0,
    disconnected = 0;
  const levels = [];
  t.mock.method(Date, 'now', () => now);
  window.setInterval = (callback) => {
    nextFrame = callback;
    return 1;
  };
  window.clearInterval = () => {
    nextFrame = null;
    cancelled++;
  };
  window.AudioContext = class {
    async resume() {}
    async close() {
      closed++;
    }
    createMediaStreamSource() {
      return {
        connect() {},
        disconnect() {
          disconnected++;
        },
      };
    }
    createAnalyser() {
      return {
        fftSize: 512,
        getByteTimeDomainData(samples) {
          samples.fill(128 + amplitude);
        },
        disconnect() {
          disconnected++;
        },
      };
    }
  };
  const voice = createVoiceInput({
    onTranscript() {},
    onError: assert.fail,
    onStatus() {},
    onRecording() {},
    onBusy() {},
    onLevel: (level) => levels.push(level),
  });
  try {
    await voice.toggle();
    await Promise.resolve();
    assert.equal(levels.at(-1), 0);
    amplitude = 8;
    now = 50;
    nextFrame();
    now = 300;
    nextFrame();
    const quiet = levels.at(-1);
    amplitude = 80;
    nextFrame();
    assert(levels.at(-1) > quiet && quiet > 0);
    assert(levels.every((level) => level >= 0 && level <= 1));
    amplitude = 0;
    for (let i = 0; i < 60; i++) nextFrame();
    assert(levels.at(-1) < 0.001);
    await voice.toggle();
    await env.recorder.completion;
    assert.equal(levels.at(-1), 0);
    assert.equal(closed, 1);
    assert.equal(disconnected, 2);
    assert.equal(cancelled, 1);
    assert.equal(env.stopped, 1);
  } finally {
    voice.destroy();
    env.restore();
  }
});

for (const spoken of [true, false]) {
  test(`automatic silence stop ${spoken ? 'transcribes speech once' : 'skips empty uploads'} and resets the button`, async (t) => {
    const requests = [],
      phases = [],
      transcripts = [];
    const env = browserMocks(async (url) => {
      requests.push(url);
      return {
        ok: true,
        json: async () =>
          url.endsWith('/status') ? { ready: true } : { text: 'Маргааш ном уншина' },
      };
    });
    let now = 0,
      amplitude = 0,
      sample;
    t.mock.method(Date, 'now', () => now);
    window.setInterval = (callback) => {
      sample = callback;
      return 1;
    };
    window.clearInterval = () => {
      sample = null;
    };
    window.AudioContext = class {
      async resume() {}
      async close() {}
      createMediaStreamSource() {
        return { connect() {}, disconnect() {} };
      }
      createAnalyser() {
        return {
          fftSize: 512,
          disconnect() {},
          getByteTimeDomainData(samples) {
            samples.fill(128 + amplitude);
          },
          ...(spoken
            ? {
                getFloatTimeDomainData(samples) {
                  samples.fill(amplitude / 128);
                },
              }
            : {}),
        };
      }
    };
    const voice = createVoiceInput({
      onTranscript: (text) => transcripts.push(text),
      onPhase: (phase) => phases.push(phase),
      onError: assert.fail,
      onStatus() {},
      onBusy() {},
      onRecording() {},
    });
    try {
      await voice.toggle();
      await Promise.resolve();
      if (spoken) {
        amplitude = 10;
        now = 100;
        sample();
        now = 400;
        sample();
        amplitude = 0;
        now = 1000;
        sample();
        assert.equal(env.recorder.state, 'recording');
        now = 1900;
        sample();
      } else {
        now = 8000;
        sample();
      }
      await env.recorder.completion;
      assert.equal(env.recorder.state, 'inactive');
      assert.equal(env.stopped, 1);
      assert.equal(requests.filter((url) => url.endsWith('/transcribe')).length, spoken ? 1 : 0);
      assert.equal(transcripts.length, spoken ? 1 : 0);
      assert.deepEqual(
        phases,
        spoken
          ? ['preparing', 'listening', 'transcribing', 'idle']
          : ['preparing', 'listening', 'idle'],
      );
    } finally {
      voice.destroy();
      env.restore();
    }
  });
}

test('corrupted or wrong-script voice output never becomes a Mongolian task', () => {
  assert.throws(
    () => validateTranscript({ text: 'ల్న్తరమ కోవాల్aspberry�Kap', language: 'mn' }),
    (error) => error.status === 422,
  );
  assert.throws(
    () => validateTranscript({ text: 'Ном унших �', language: 'mn' }),
    (error) => error.status === 422,
  );
  assert.throws(
    () => validateTranscript({ text: 'Ном унших', language: 'te' }),
    (error) => error.status === 422,
  );
  assert.deepEqual(validateTranscript({ text: 'Маргааш 12 цагт ном уншина', language: 'mn' }), {
    text: 'Маргааш 12 цагт ном уншина',
    language: 'mn',
  });
});

test('shared Python decoder and model activation guards', async (t) => {
  let python = '.venv/bin/python';
  try {
    await access(python);
  } catch {
    python = process.platform === 'win32' ? 'python' : 'python3';
  }
  try {
    const result = await promisify(execFile)(
      python,
      ['-m', 'unittest', 'discover', '-s', 'tests/python', '-p', 'test_voice.py', '-v'],
      { env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' }, timeout: 20000, maxBuffer: 100000 },
    );
    assert.match(result.stderr, /OK/);
  } catch (error) {
    if (error.code === 'ENOENT') {
      t.skip('Python is not installed; install it for voice recognition.');
      return;
    }
    throw error;
  }
});
