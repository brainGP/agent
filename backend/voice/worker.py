"""Private, independently deployable Mongolian Whisper worker."""
import io
import json
import threading
import os
from worker_auth import authorized
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from faster_whisper import WhisperModel
from faster_whisper.audio import decode_audio
from model_settings import MODEL_DIR, model_ready
from recognition import RecognitionError, transcribe_audio

token = os.environ.get('VOICE_SERVICE_TOKEN', '')
require_auth = os.environ.get('VOICE_REQUIRE_AUTH', '0') == '1'
if require_auth and len(token) < 32:
    raise RuntimeError('VOICE_SERVICE_TOKEN must be at least 32 characters.')

if not model_ready():
    raise RuntimeError('Mongolian voice model needs setup/upgrade. Run npm run setup:voice.')

model = WhisperModel(str(MODEL_DIR), device='cpu', compute_type='int8', local_files_only=True)
lock = threading.Lock()


class Handler(BaseHTTPRequestHandler):
    def send_json(self, status, value):
        body = json.dumps(value, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        self.send_json(200 if self.path == '/health' else 404, {'ready': self.path == '/health', 'language':'mn', 'version':2})

    def do_POST(self):
        if require_auth and not authorized(self.headers.get('Authorization'), token):
            return self.send_json(401, {'error':'Unauthorized'})
        if self.path != '/transcribe':
            return self.send_json(404, {'error': 'Олдсонгүй.'})
        try:
            size = int(self.headers.get('Content-Length', '0'))
        except ValueError:
            return self.send_json(400, {'error': 'Хэмжээ буруу байна.'})
        if size < 1 or size > 4 * 1024 * 1024:
            return self.send_json(413, {'error': 'Бичлэг 4 MB-аас хэтэрсэн эсвэл хоосон байна.'})
        if not lock.acquire(blocking=False):
            return self.send_json(429, {'error': 'Дуу таних сервер завгүй байна. Түр хүлээгээд дахин оролдоорой.'})
        try:
            self.connection.settimeout(30)
            audio = decode_audio(io.BytesIO(self.rfile.read(size)), sampling_rate=16000)
            text = transcribe_audio(model, audio)
            self.send_json(200, {'text': text, 'language': 'mn'})
        except RecognitionError as error:
            self.send_json(422, {'error': str(error)})
        except Exception:
            self.send_json(422, {'error': 'Дууг таньж чадсангүй.'})
        finally:
            lock.release()


ThreadingHTTPServer(('0.0.0.0', int(os.environ.get('PORT', '8080'))), Handler).serve_forever()
