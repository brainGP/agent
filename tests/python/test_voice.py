import json
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'backend' / 'voice'))
from recognition import RecognitionError, validate_text, transcribe_audio
import prepare_model
import model_settings
from worker_auth import authorized
try:
    import numpy as np
except ImportError:
    np = None


class VoiceTextTests(unittest.TestCase):
    def test_remote_worker_rejects_missing_wrong_and_malformed_tokens(self):
        token = 'a' * 64
        self.assertTrue(authorized('Bearer ' + token, token))
        for header in [None, '', 'Bearer wrong', 'Basic ' + token, 'Bearer ' + token + 'x', 'Bearer монгол']:
            self.assertFalse(authorized(header, token))

    def test_mongolian_cyrillic_and_short_names(self):
        self.assertEqual(validate_text('Маргааш 12 цагт ном уншина.'), 'Маргааш 12 цагт ном уншина.')
        self.assertEqual(validate_text('API'), 'API')

    def test_bad_scripts_replacement_characters_and_repetition(self):
        for text in ['ల్న్తరమ కోవాల్aspberry�Kap', 'Ном унших �', 'Это test\x00', 'hello there world', 'ном ' * 15]:
            with self.subTest(text=text):
                with self.assertRaises(RecognitionError):
                    validate_text(text)

    @unittest.skipIf(np is None, 'NumPy is installed by voice setup')
    def test_decoder_is_deterministic_and_forces_mongolian(self):
        calls = []
        class Model:
            def transcribe(self, audio, **options):
                calls.append(options)
                return iter([types.SimpleNamespace(text='Багш руу залгах', no_speech_prob=0.01, avg_logprob=-0.3, compression_ratio=1.1)]), None
        self.assertEqual(transcribe_audio(Model(), np.full(16000, 0.05, dtype=np.float32)), 'Багш руу залгах')
        self.assertEqual(calls[0]['language'], 'mn')
        self.assertEqual(calls[0]['task'], 'transcribe')
        self.assertEqual(calls[0]['temperature'], 0.0)
        self.assertFalse(calls[0]['condition_on_previous_text'])

    @unittest.skipIf(np is None, 'NumPy is installed by voice setup')
    def test_silence_and_uncertain_segments_do_not_produce_partial_commands(self):
        class Model:
            def transcribe(self, audio, **options):
                return iter([types.SimpleNamespace(text='Ном унших', no_speech_prob=0.01, avg_logprob=-2.0, compression_ratio=1.1)]), None
        for audio in [np.zeros(16000), np.full(16000, 0.05)]:
            with self.assertRaises(RecognitionError):
                transcribe_audio(Model(), audio)


class ModelPreparationTests(unittest.TestCase):
    def test_v5_token_metadata_preserves_tokens_without_mutating_download(self):
        with tempfile.TemporaryDirectory() as folder:
            source = Path(folder) / 'download'
            source.mkdir()
            config = {'extra_special_tokens': ['<|mn|>', '<|en|>'],
                      'additional_special_tokens': ['<|en|>']}
            (source / 'tokenizer_config.json').write_text(json.dumps(config))
            (source / 'model.safetensors').write_bytes(b'weights')
            target = Path(prepare_model.converter_source(source, Path(folder) / 'compatible'))
            adapted = json.loads((target / 'tokenizer_config.json').read_text())
            self.assertNotIn('extra_special_tokens', adapted)
            self.assertEqual(adapted['additional_special_tokens'], ['<|en|>', '<|mn|>'])
            self.assertEqual(json.loads((source / 'tokenizer_config.json').read_text()), config)
            self.assertEqual((target / 'model.safetensors').read_bytes(), b'weights')

    def test_model_swap_keeps_old_artifact_and_repeated_setup_is_idempotent(self):
        self.exercise(False)

    def test_failed_model_validation_keeps_old_artifact_active(self):
        self.exercise(True)

    def exercise(self, fail):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder) / 'server' / 'data'
            active = root / 'whisper-model'
            active.mkdir(parents=True)
            (active / 'model.bin').write_bytes(b'old model')
            (active / '.ready').write_text('small:mn')
            conversions = []
            class Converter:
                def __init__(self, source, **options):
                    self.options = options
                    self.assert_remote = options['trust_remote_code'] is False
                def convert(self, target, **options):
                    conversions.append(options)
                    Path(target).mkdir()
                    (Path(target) / 'model.bin').write_bytes(b'new model')
            class Model:
                def __init__(self, *args, **kwargs):
                    if fail:
                        raise RuntimeError('model does not load')
                    self.model = types.SimpleNamespace(is_multilingual=True)
                    self.supported_languages = ['mn']
                    self.hf_tokenizer = types.SimpleNamespace(token_to_id=lambda token: 50314)
            hf = types.ModuleType('huggingface_hub')
            def download(*args, **options):
                self.assertEqual(options['revision'], prepare_model.REVISION)
                self.assertFalse(options['token'])
                return folder
            hf.snapshot_download = download
            converter_module = types.ModuleType('ctranslate2.converters')
            converter_module.TransformersConverter = Converter
            fw = types.ModuleType('faster_whisper')
            fw.WhisperModel = Model
            with patch.dict(sys.modules, {'huggingface_hub': hf, 'ctranslate2.converters': converter_module, 'faster_whisper': fw}), patch.object(prepare_model, 'MODEL_ROOT', root), patch.object(prepare_model, 'MODEL_DIR', active), patch.object(model_settings, 'MODEL_DIR', active):
                if fail:
                    with self.assertRaises(RuntimeError):
                        prepare_model.prepare()
                    self.assertEqual((active / 'model.bin').read_bytes(), b'old model')
                    self.assertFalse((root / 'whisper-model-previous').exists())
                else:
                    prepare_model.prepare()
                    self.assertEqual((active / 'model.bin').read_bytes(), b'new model')
                    self.assertEqual((root / 'whisper-model-previous' / 'model.bin').read_bytes(), b'old model')
                    manifest = json.loads((active / '.ready').read_text())
                    self.assertEqual(manifest['revision'], prepare_model.REVISION)
                    prepare_model.prepare()
                    self.assertEqual(len(conversions), 1)
                self.assertFalse(list(root.glob('whisper-build-*')))


if __name__ == '__main__':
    unittest.main()
