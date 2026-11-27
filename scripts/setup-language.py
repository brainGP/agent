"""Fetch only the Mongolian scheduling subset of Amazon MASSIVE 1.1.

The official release is a multilingual archive, so it is streamed and only the
mn-MN member is read. No archive paths are extracted onto the filesystem.
"""
import hashlib
import io
import json
import sys
import tarfile
import urllib.request
from pathlib import Path

SOURCE = 'https://amazon-massive-nlu-dataset.s3.amazonaws.com/amazon-massive-dataset-1.1.tar.gz'
ROOT = Path(__file__).resolve().parents[1]
LEGACY_DATA = ROOT / 'server' / 'data'
DIRECTORY = (LEGACY_DATA if LEGACY_DATA.exists() else ROOT / 'backend' / 'data') / 'language'
INTENTS = {'calendar_set', 'calendar_query', 'calendar_remove', 'datetime_query', 'alarm_set'}


class LimitedReader:
    def __init__(self, response):
        self.response, self.size = response, 0

    def read(self, amount=-1):
        chunk = self.response.read(amount)
        self.size += len(chunk)
        if self.size > 750 * 1024 * 1024:
            raise ValueError('Download exceeded 750 MB; stopped.')
        return chunk


def collect(stream):
    rows = {'train': [], 'dev': [], 'test': []}
    seen = set()
    for line in stream:
        row = json.loads(line)
        if row.get('locale') != 'mn-MN' or row.get('intent') not in INTENTS:
            continue
        partition = row.get('partition')
        if partition not in rows or row.get('id') in seen:
            continue
        seen.add(row['id'])
        rows[partition].append({'source': 'Amazon MASSIVE 1.1', 'id': row['id'], 'text': row['utt'], 'intent': row['intent'], 'annotated': row['annot_utt']})
    return rows


def main():
    print('Downloading the official MASSIVE 1.1 archive; retaining only Mongolian calendar/date/time examples.', flush=True)
    with urllib.request.urlopen(SOURCE, timeout=60) as response:
        with tarfile.open(fileobj=LimitedReader(response), mode='r|gz') as archive:
            for member in archive:
                if not member.isfile() or Path(member.name).name != 'mn-MN.jsonl':
                    continue
                if member.size > 100 * 1024 * 1024:
                    raise ValueError('Unexpectedly large Mongolian data member.')
                with archive.extractfile(member) as data:
                    rows = collect(io.TextIOWrapper(data, encoding='utf-8'))
                break
            else:
                raise ValueError('mn-MN.jsonl was not found in the archive.')
    if not rows['train']:
        raise ValueError('No usable training rows found; existing files were left unchanged.')
    DIRECTORY.mkdir(parents=True, exist_ok=True)
    manifest = {'source': SOURCE, 'dataset': 'Amazon MASSIVE 1.1', 'locale': 'mn-MN', 'license': 'CC-BY-4.0', 'attribution': 'FitzGerald et al., MASSIVE: A 1M-Example Multilingual Natural Language Understanding Dataset with 51 Typologically-Diverse Languages (2022), Amazon Science', 'changes': 'Filtered scheduling intents and fields; partitions preserved.', 'files': {}}
    for partition, data in rows.items():
        name = f'massive-{partition}.json'
        content = json.dumps(data, ensure_ascii=False, indent=2).encode('utf-8')
        temporary = DIRECTORY / f'{name}.tmp'
        temporary.write_bytes(content)
        temporary.replace(DIRECTORY / name)
        manifest['files'][name] = {'rows': len(data), 'sha256': hashlib.sha256(content).hexdigest()}
    (DIRECTORY / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(manifest['files'], indent=2))
    print('Restart the app to load train examples. Dev/test rows are excluded from runtime retrieval. No model has been trained.')


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        print(f'Language data setup failed: {error}', file=sys.stderr)
        sys.exit(1)
