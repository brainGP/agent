import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
LEGACY_DATA = ROOT / 'server' / 'data'
DATA = LEGACY_DATA if LEGACY_DATA.exists() else ROOT / 'backend' / 'data'
MODEL_DIR = DATA / 'whisper-model'
SETTINGS = json.loads((Path(__file__).parent / 'model.json').read_text(encoding='utf-8'))


def model_ready():
    try:
        manifest = json.loads((MODEL_DIR / '.ready').read_text(encoding='utf-8'))
        return all(manifest.get(key) == SETTINGS[key] for key in ('version', 'source', 'revision', 'language'))
    except (OSError, ValueError, TypeError):
        return False
