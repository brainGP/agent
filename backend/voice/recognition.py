"""Shared deterministic Mongolian decoder for the CLI and HTTP voice worker."""
import math
import unicodedata

ERROR_TEXT = 'Монгол яриаг тодорхой таньж чадсангүй. Микрофондоо ойрхон, богино өгүүлбэрээр дахин хэлээрэй.'


class RecognitionError(ValueError):
    pass


def validate_text(text):
    text = unicodedata.normalize('NFC', text).strip()
    if not text:
        raise RecognitionError('Яриа сонсогдсонгүй. Микрофоноо шалгаад дахин хэлээрэй.')
    letters = [char for char in text if unicodedata.category(char).startswith('L')]
    if '\ufffd' in text or any(unicodedata.category(char) == 'Cc' and char not in '\n\r\t' for char in text):
        raise RecognitionError(ERROR_TEXT)
    if any(not (unicodedata.name(char, '').startswith('CYRILLIC') or unicodedata.name(char, '').startswith('LATIN')) for char in letters):
        raise RecognitionError(ERROR_TEXT)
    cyrillic = sum(unicodedata.name(char, '').startswith('CYRILLIC') for char in letters)
    if not letters or (len(letters) > 8 and cyrillic / len(letters) < 0.45):
        raise RecognitionError(ERROR_TEXT)
    words = text.casefold().split()
    if len(words) >= 12 and len(set(words)) <= 2:
        raise RecognitionError(ERROR_TEXT)
    return text


def transcribe_audio(model, audio):
    if len(audio) < 6400:
        raise RecognitionError('Бичлэг хэт богино байна. Микрофоноо асаагаад өгүүлбэрээ хэлээрэй.')
    if len(audio) > 61 * 16000:
        raise RecognitionError('Бичлэг 60 секундээс урт байна.')
    import numpy as np
    if not np.isfinite(audio).all():
        raise RecognitionError('Аудио бичлэг гэмтсэн байна. Дахин бичээрэй.')
    rms = float(np.sqrt(np.mean(np.square(audio, dtype=np.float64))))
    if not math.isfinite(rms) or rms < 0.0001:
        raise RecognitionError('Дуу хэт сул эсвэл чимээгүй байна. Микрофоноо шалгаарай.')
    segments, _ = model.transcribe(
        audio, language='mn', task='transcribe', beam_size=5,
        temperature=0.0, best_of=1, vad_filter=True,
        vad_parameters={'min_silence_duration_ms': 500},
        condition_on_previous_text=False, without_timestamps=True,
        initial_prompt='Монгол хэл. Кирилл бичиг.',
        max_new_tokens=256,
    )
    parts = []
    for segment in segments:
        if segment.no_speech_prob >= 0.7 and segment.avg_logprob < -1.0:
            continue
        if segment.avg_logprob < -1.6 or segment.compression_ratio > 2.8:
            raise RecognitionError(ERROR_TEXT)
        parts.append(segment.text.strip())
    # Reject the whole uncertain transcript. Do not remove unknown-script words
    # and silently turn a broken multi-task recording into a partial command.
    return validate_text(' '.join(parts))
