"""Local Mongolian transcription. stdout is a single UTF-8 JSON response."""
import json
import sys
from recognition import RecognitionError, transcribe_audio

from model_settings import MODEL_DIR


def main():
    if len(sys.argv) < 2:
        raise ValueError('Provide an audio file or --prepare.')
    if sys.argv[1] == '--prepare':
        from prepare_model import prepare
        prepare()
        return
    from faster_whisper import WhisperModel
    from faster_whisper.audio import decode_audio
    audio = decode_audio(sys.argv[1], sampling_rate=16000)
    model = WhisperModel(str(MODEL_DIR), device='cpu', compute_type='int8', local_files_only=True)
    try:
        text = transcribe_audio(model, audio)
        print(json.dumps({'text': text, 'language': 'mn'}, ensure_ascii=False))
    except RecognitionError as error:
        print(json.dumps({'error': str(error)}, ensure_ascii=False))


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
