import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const python = join(
  root,
  '.venv',
  process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python',
);
function run(command, args) {
  const result = spawnSync(command, args, {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, HF_HOME: join(root, '.cache', 'huggingface') },
  });
  if (result.error) console.error(result.error.message);
  if (result.status !== 0) process.exit(result.status || 1);
}
console.log(
  'Mongolian voice setup: fine-tuned Mongolian Whisper, one-time download/conversion. The previous model is kept for rollback.',
);
run(process.env.PYTHON || 'python3', ['-m', 'venv', '.venv']);
run(python, [
  '-m',
  'pip',
  'install',
  '--disable-pip-version-check',
  '--no-cache-dir',
  '-r',
  'backend/voice/requirements.txt',
]);
if (process.platform === 'linux')
  run(python, [
    '-m',
    'pip',
    'install',
    '--no-cache-dir',
    'torch>=2.6,<3',
    '--index-url',
    'https://download.pytorch.org/whl/cpu',
  ]);
run(python, [
  '-m',
  'pip',
  'install',
  '--disable-pip-version-check',
  '--no-cache-dir',
  '-r',
  'backend/voice/requirements-model.txt',
]);
run(python, ['backend/voice/transcribe.py', '--prepare']);
console.log('Voice is ready. Start or restart npm start, then refresh the page.');
