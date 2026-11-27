# Mongolian voice recognition

The app records microphone audio in the browser and sends it to its authenticated backend. Audio is decoded/resampled to mono 16 kHz and transcribed locally. The transcript is editable and is never submitted as a task automatically.

## Upgrade the previous model

Run from the project directory in your own terminal:

```sh
npm run setup:voice
npm run dev
```

Restart any separate voice worker too. The old setup downloaded generic multilingual Whisper Small. A Mongolian language token does not guarantee accurate Mongolian recognition. The new setup downloads a pinned Mongolian fine-tune and converts it once into CTranslate2 INT8 for the existing CPU runtime:

- Source: [Blgn94/whisper-small-mn-v3](https://huggingface.co/Blgn94/whisper-small-mn-v3)
- Revision: `c428c628ae41d87711eb0b5486f063dc89f293e6`
- Model/license metadata: `backend/voice/model.json`
- One-time conversion packages: `backend/voice/requirements-model.txt`
- Runtime packages: `backend/voice/requirements.txt`

The source weights are about 967 MB, plus conversion dependencies. The converted INT8 model is smaller. Source downloads cache in `.cache/voice-source`. Conversion uses safetensors and a known Whisper architecture without executing model repository Python. The pinned model card describes weaker performance on noisy/spontaneous microphone speech; its published results are not a benchmark of this app or your voice.

The installer builds in a staging directory, checks that the converted model loads with a Mongolian token, then activates it. The previous artifact is kept in `backend/data/whisper-model-previous` for rollback. Failed downloads/conversion leave the old artifact intact. Repeated setup skips a conversion when the matching pinned model is already valid. An existing backup is never deleted automatically.

The source tokenizer uses Transformers 5's list of extra special tokens. Conversion adapts that list to Transformers 4's `additional_special_tokens` field in a staging copy, preserving tokens and leaving the pinned download unchanged.

A legacy `small:mn` marker is now reported as needing an upgrade. This prevents the old model from continuing to insert the reported garbage while setup is incomplete. The active marker records model source, revision, language and format version. Local and remote readiness checks require the updated manifest/protocol.

## Decoding and output validation

Both `transcribe.py` and `worker.py` call the same decoder. They force Mongolian transcription, use deterministic temperature 0 instead of escalating random sampling, and disable conditioning on previously generated text. A short Cyrillic/Mongolian hint, VAD and bounded generation support short scheduling commands.

Silence, recordings under 0.4 seconds, invalid sample values, very low-confidence segments, excessive repetition, replacement characters and unrelated scripts are rejected. The complete uncertain transcript is rejected rather than deleting bad words and silently returning only part of a multi-task command. Both the Python decoder and Node API check output. Proper Mongolian text can include short Latin product names; this is a validity filter, not a translation or proof that every accepted word was spoken.

The browser requests mono audio with echo cancellation, noise suppression and automatic gain where supported. PyAV performs actual resampling; the app does not assume the microphone natively records at 16 kHz. UTF-8 is explicit throughout the Python JSON and HTTP path. Uploaded recordings are temporary and removed after processing.

The browser samples microphone energy at 20 Hz to drive the icon and detect when a turn ends. Sustained sound for at least 180 ms marks speech activity; after activity, 1.5 seconds of quiet finishes the recording automatically. Short pauses can resume the same recording. Eight seconds without detected speech stops without uploading, avoiding unnecessary inference and silence hallucinations. The threshold follows quiet background levels; this energy detector is a turn-ending heuristic, not a semantic speech classifier. Loud background audio can still hold it open, so the manual stop and 60-second cap remain available. If Web Audio is unavailable, manual recording/transcription continues to work. Float samples preserve quiet-signal detail on supported browsers.

The composer shows preparation, listening and transcription separately, and explains automatic finishing. Recognized text remains editable before sending. Readiness requests time out after 10 seconds; audio analysis, timers and tracks are released on stop or navigation. Active button hover stays transparent so it does not obscure the volume rings.

## Separate worker

Public deployment uses `VOICE_SERVICE_URL` plus `VOICE_SERVICE_TOKEN`; see [Vercel deployment](../deploy/VERCEL.md). Docker voice images require authentication by default. Only the legacy private-network Compose/Kubernetes templates explicitly opt out with `VOICE_REQUIRE_AUTH=0`. Public transcription rejects missing/wrong bearer tokens before decoding audio. Uploads are capped at 4 MiB to stay below the standard Vercel request-body limit.

Rebuild `Dockerfile.voice` after updating. The multistage image converts the model at build time and leaves Torch/Transformers and source-weight caches out of the runtime image. `/health` reports protocol version 2 and language `mn`; old workers require an upgrade rather than being treated as ready merely because HTTP returned 200. Docker execution has not been verified here.

## Verification boundary

Regression tests cover the exact mixed-script/replacement-character failure, silence/confidence rejection, deterministic Mongolian settings, local/worker use of the same decoder, safe model activation/rollback and browser recording/error cleanup. Decoder/model-install tests use controlled model doubles; they do not establish recognition accuracy on real speech.

The pinned fine-tune was converted locally and activated on 2026-11-21. Its INT8 artifact loads successfully and includes the Mongolian language token. Real microphone accuracy has not been verified here. Try a clear short Mongolian sentence; if output remains wrong, a short recording plus its intended transcript is needed to diagnose microphone/codec/model accuracy.

Development startup also has a regression test through the actual `npm run dev` launcher. The server removes Node watch mode's dependency-reporting flag before Next forks workers; explicit source watches remain enabled. This prevents Node watch IPC messages from being misread as Next worker replies (`Unexpected response from worker: undefined`).

Workspace paths: Python source is `backend/voice`; browser recording is `frontend/src/lib/voice.js`; limits are `shared/voice-limits.js`. Root `.venv` remains in place. Existing downloaded models remain in legacy `server/data` when present; new installs use `backend/data`.
