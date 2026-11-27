"""Build a pinned Mongolian fine-tune as CTranslate2 INT8; activate only after validation."""
import json
import os
import shutil
import tempfile
from datetime import datetime, timezone
from pathlib import Path

from model_settings import MODEL_DIR, SETTINGS, model_ready
MODEL_ROOT = MODEL_DIR.parent
SOURCE = SETTINGS['source']
REVISION = SETTINGS['revision']


def converter_source(source_dir, target):
    """Adapt Transformers 5 token metadata for the pinned v4 converter."""
    target.mkdir()
    for source in Path(source_dir).iterdir():
        if not source.is_file():
            continue
        destination = target / source.name
        if source.name == 'tokenizer_config.json':
            config = json.loads(source.read_text(encoding='utf-8'))
            extra = config.get('extra_special_tokens')
            if isinstance(extra, list):
                # v5 stores unnamed tokens here; v4 reserves this key for a map
                # of named tokens and calls .keys(). Preserve all token strings.
                config.pop('extra_special_tokens')
                config['additional_special_tokens'] = list(dict.fromkeys(
                    config.get('additional_special_tokens', []) + extra))
            destination.write_text(json.dumps(config, ensure_ascii=False), encoding='utf-8')
        else:
            # Share immutable weights without allocating another ~1 GB copy.
            try:
                os.link(source.resolve(), destination)
            except OSError:
                shutil.copyfile(source, destination)
    return str(target)


def prepare():
    from huggingface_hub import snapshot_download
    from ctranslate2.converters import TransformersConverter
    from faster_whisper import WhisperModel
    if model_ready():
        model = WhisperModel(str(MODEL_DIR), device='cpu', compute_type='int8', local_files_only=True)
        if 'mn' not in model.supported_languages:
            raise RuntimeError('The installed model cannot transcribe Mongolian.')
        print('The pinned Mongolian model is already ready.', flush=True)
        return
    MODEL_ROOT.mkdir(parents=True, exist_ok=True)
    # Only known architecture + safetensors; no repository Python is executed.
    source_dir = snapshot_download(
        SOURCE, revision=REVISION, token=False, cache_dir=str(MODEL_ROOT.parents[1] / '.cache' / 'voice-source'),
        allow_patterns=['config.json', 'generation_config.json', 'model.safetensors',
                        'tokenizer.json', 'tokenizer_config.json', 'processor_config.json',
                        'preprocessor_config.json', 'special_tokens_map.json', 'vocab.json',
                        'merges.txt', 'normalizer.json', 'added_tokens.json'],
    )
    stage = Path(tempfile.mkdtemp(prefix='whisper-build-', dir=MODEL_ROOT))
    converted = stage / 'model'
    try:
        compatible_source = converter_source(source_dir, stage / 'source')
        converter = TransformersConverter(compatible_source, copy_files=['tokenizer.json'],
                                          load_as_float16=False, trust_remote_code=False)
        converter.convert(str(converted), quantization='int8')
        model = WhisperModel(str(converted), device='cpu', compute_type='int8', local_files_only=True)
        if not model.model.is_multilingual or 'mn' not in model.supported_languages:
            raise RuntimeError('The downloaded model cannot transcribe Mongolian.')
        tokenizer = model.hf_tokenizer
        if tokenizer.token_to_id('<|mn|>') is None:
            raise RuntimeError('Model/tokenizer Mongolian language token is missing.')
        del model
        manifest = {**SETTINGS,
                    'quantization': 'int8', 'preparedAt': datetime.now(timezone.utc).isoformat()}
        (converted / '.ready').write_text(json.dumps(manifest), encoding='utf-8')
        # Keep the previous artifact for rollback; never expose a partial download.
        backup = MODEL_ROOT / 'whisper-model-previous'
        if backup.exists():
            raise RuntimeError('A previous model backup already exists. Keep or move it before another upgrade.')
        previous_moved = False
        if MODEL_DIR.exists():
            MODEL_DIR.rename(backup)
            previous_moved = True
        try:
            converted.rename(MODEL_DIR)
        except Exception:
            if previous_moved:
                backup.rename(MODEL_DIR)
            raise
        print('Mongolian-tuned INT8 model activated. Restart the voice worker/app.', flush=True)
    finally:
        shutil.rmtree(stage, ignore_errors=True)


if __name__ == '__main__':
    prepare()
