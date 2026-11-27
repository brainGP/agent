// Records on the device, then asks our own backend to transcribe in Mongolian.
// Browser SpeechRecognition is deliberately not used: its remote service can fail.
import { MAX_AUDIO_BYTES } from '../../../shared/voice-limits.js';
export function createSpeechActivity(startedAt) {
  let noise = 0.003,
    candidate = null,
    lastSpeech = startedAt,
    heardSpeech = false;
  return (rms, now) => {
    const threshold = Math.max(candidate !== null || heardSpeech ? 0.006 : 0.01, noise * 2.5);
    if (rms >= threshold) {
      candidate ??= now;
      if (now - candidate >= 180) heardSpeech = true;
      lastSpeech = now;
    } else {
      candidate = null;
      // Slowly follow quiet background noise without learning speech as noise.
      noise += (Math.min(rms, 0.015) - noise) * 0.04;
    }
    return {
      heardSpeech,
      stop:
        heardSpeech && now - lastSpeech >= 1500
          ? 'silence'
          : !heardSpeech && now - startedAt >= 8000
            ? 'empty'
            : null,
    };
  };
}

export function createVoiceInput({
  onTranscript,
  onError,
  onStatus,
  onRecording,
  onBusy,
  onLevel = () => {},
  onPhase = () => {},
}) {
  let recorder = null,
    stream = null,
    timer = null,
    working = false,
    disposed = false,
    activeController = null;
  let audioContext = null,
    audioSource = null,
    analyser = null,
    levelTimer = null;
  let activity = null,
    heardSpeech = false,
    metering = false;
  const available = !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
  function stopMeter() {
    if (levelTimer !== null) window.clearInterval(levelTimer);
    levelTimer = null;
    audioSource?.disconnect();
    analyser?.disconnect();
    audioSource = analyser = null;
    if (audioContext) audioContext.close().catch(() => {});
    audioContext = null;
    onLevel(0);
  }
  async function startMeter() {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) {
      onStatus('Сонсож байна… Дуусгахдаа микрофоныг дахин дарна уу.');
      return;
    }
    let context;
    try {
      context = new AudioContext();
      audioContext = context;
      await context.resume();
      if (disposed || audioContext !== context || recorder?.state !== 'recording') return;
      audioSource = context.createMediaStreamSource(stream);
      analyser = context.createAnalyser();
      analyser.fftSize = 2048;
      audioSource.connect(analyser);
      const floatSamples = typeof analyser.getFloatTimeDomainData === 'function';
      const samples = floatSamples
        ? new Float32Array(analyser.fftSize)
        : new Uint8Array(analyser.fftSize);
      let level = 0;
      activity = createSpeechActivity(Date.now());
      metering = true;
      const measure = () => {
        if (floatSamples) analyser.getFloatTimeDomainData(samples);
        else analyser.getByteTimeDomainData(samples);
        let energy = 0;
        for (const sample of samples) energy += (floatSamples ? sample : (sample - 128) / 128) ** 2;
        const rms = Math.sqrt(energy / samples.length);
        const target = Math.sqrt(Math.min(1, Math.max(0, (rms - 0.008) * 5)));
        level += (target - level) * (target > level ? 0.55 : 0.18);
        onLevel(level);
        const result = activity(rms, Date.now());
        heardSpeech = result.heardSpeech;
        if (result.stop && recorder?.state === 'recording') recorder.stop();
      };
      levelTimer = window.setInterval(measure, 50);
      measure();
    } catch {
      // Recording still works if Web Audio is unavailable or suspended.
      if (audioContext === context) {
        stopMeter();
        metering = false;
        onStatus('Сонсож байна… Дуусгахдаа микрофоныг дахин дарна уу.');
      }
    }
  }
  function release() {
    clearTimeout(timer);
    timer = null;
    stopMeter();
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
  }
  async function toggle() {
    if (disposed) return;
    if (recorder?.state === 'recording') {
      recorder.stop();
      return;
    }
    if (working) return;
    if (!available) {
      onError(
        'Микрофон ашиглахад localhost эсвэл HTTPS болон MediaRecorder дэмждэг хөтөч шаардлагатай.',
      );
      return;
    }
    working = true;
    heardSpeech = false;
    metering = false;
    onBusy(true);
    onPhase('preparing');
    let started = false;
    try {
      const statusController = new AbortController();
      activeController = statusController;
      const statusTimeout = setTimeout(() => statusController.abort(), 10000);
      let statusResponse;
      try {
        statusResponse = await fetch('/api/voice/status', { signal: statusController.signal });
      } finally {
        clearTimeout(statusTimeout);
        activeController = null;
      }
      if (!statusResponse.ok)
        throw new Error('Дуу таних сервертэй холбогдсонгүй. Серверээ шалгаарай.');
      const status = await statusResponse.json();
      if (!status.ready) throw new Error(status.message);
      if (disposed) return;
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: { ideal: 1 },
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (disposed) {
        release();
        return;
      }
      const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) =>
        MediaRecorder.isTypeSupported(t),
      );
      recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      const chunks = [];
      let size = 0;
      let failed = false;
      recorder.ondataavailable = (e) => {
        if (e.data.size) {
          chunks.push(e.data);
          size += e.data.size;
          if (size > MAX_AUDIO_BYTES && recorder.state === 'recording') recorder.stop();
        }
      };
      recorder.onerror = () => {
        failed = true;
        onError('Микрофоны бичлэг тасарлаа. Дахин оролдоорой.');
        if (recorder.state !== 'inactive') recorder.stop();
      };
      recorder.onstop = async () => {
        if (disposed) {
          release();
          return;
        }
        release();
        onRecording(false);
        onBusy(true);
        try {
          if (failed) return;
          if (metering && !heardSpeech) {
            onStatus('Яриа сонсогдсонгүй. Микрофоноо дахин дарж яриарай.');
            return;
          }
          const audio = new Blob(chunks, { type: recorder.mimeType || mimeType || 'audio/webm' });
          if (!audio.size) throw new Error('Бичлэг хоосон байна. Дахин хэлээрэй.');
          if (size > MAX_AUDIO_BYTES)
            throw new Error('Бичлэгийн хэмжээ хэтэрлээ. Богино бичлэг хийнэ үү.');
          onStatus('Монгол яриаг таньж байна… Түр хүлээнэ үү.');
          onPhase('transcribing');
          const controller = new AbortController();
          activeController = controller;
          const timeout = setTimeout(() => controller.abort(), 190000);
          try {
            const response = await fetch('/api/voice/transcribe', {
              method: 'POST',
              headers: { 'Content-Type': audio.type },
              body: audio,
              signal: controller.signal,
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || 'Дуу танихад алдаа гарлаа.');
            if (typeof result.text !== 'string' || !result.text.trim())
              throw new Error('Яриа сонсогдсонгүй. Дахин хэлээрэй.');
            if (disposed) return;
            onTranscript(result.text);
            onStatus('Танигдсан бичвэрээ шалгаад "Илгээх" дарна уу.');
          } finally {
            clearTimeout(timeout);
            activeController = null;
          }
        } catch (error) {
          if (disposed) return;
          const message =
            error.name === 'AbortError'
              ? 'Дуу таних хугацаа хэтэрлээ. Богино бичлэгээр дахин оролдоорой.'
              : error.message;
          onError(message);
          onStatus(message);
        } finally {
          working = false;
          recorder = null;
          onBusy(false);
          onPhase('idle');
        }
      };
      recorder.start(1000);
      started = true;
      onRecording(true);
      onPhase('listening');
      onBusy(true);
      onStatus(
        'Сонсож байна… Яриад түр завсарлахад автоматаар танина. Микрофоныг дарж мөн дуусгаж болно.',
      );
      void startMeter();
      timer = setTimeout(() => {
        if (recorder?.state === 'recording') recorder.stop();
      }, 60000);
    } catch (error) {
      release();
      if (disposed) return;
      const message =
        error.name === 'AbortError'
          ? 'Дуу таних сервер хариу өгсөнгүй. Дахин оролдоорой.'
          : error.name === 'NotAllowedError'
            ? 'Микрофоны зөвшөөрөл өгөөрэй.'
            : error.name === 'NotFoundError'
              ? 'Микрофон олдсонгүй.'
              : error.message;
      onError(message);
      onStatus(message);
    } finally {
      if (!started) {
        working = false;
        onRecording(false);
        onBusy(false);
        onPhase('idle');
      }
    }
  }
  function destroy() {
    disposed = true;
    release();
    activeController?.abort();
    if (recorder?.state === 'recording') recorder.stop();
    window.removeEventListener('pagehide', destroy);
  }
  window.addEventListener('pagehide', destroy);
  return {
    available,
    toggle,
    destroy,
    stop() {
      if (recorder?.state === 'recording') recorder.stop();
    },
  };
}
