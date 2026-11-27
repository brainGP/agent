import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { mongoConnection } from '../backend/storage/connection.js';

const appFile = '.env.vercel.local',
  workerFile = 'deploy/.env.workers';
if (existsSync(appFile) || existsSync(workerFile)) {
  console.error(
    'Private deployment files already exist; no values were overwritten. Edit them directly.',
  );
  process.exitCode = 1;
} else {
  try {
    process.loadEnvFile();
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const domain =
    process.argv.find((arg) => arg.startsWith('--domain='))?.slice(9) ||
    'workers.your-domain.example';
  if (!/^[a-zA-Z0-9.-]+$/.test(domain))
    throw new Error('Provide a hostname, without a protocol/path.');
  const voice = randomBytes(32).toString('hex'),
    llm = randomBytes(32).toString('hex');
  const uri = mongoConnection();
  let dbName = process.env.MONGODB_DB;
  if (!dbName) {
    try {
      dbName = new URL(uri).pathname.slice(1);
    } catch {}
  }
  dbName ||= 'api_planner';
  const model = process.env.OLLAMA_MODEL || 'qwen3.5:2b';
  const encode = (value) => JSON.stringify(value || '');
  writeFileSync(
    appFile,
    `GOOGLE_CLIENT_ID=${encode(process.env.GOOGLE_CLIENT_ID)}\nMONGODB_URI=${encode(uri)}\nMONGODB_DB=${encode(dbName)}\nREQUIRE_SHARED_DB=1\nDB_POOL_SIZE=5\nVOICE_SERVICE_URL=https://${domain}/voice\nVOICE_SERVICE_TOKEN=${voice}\nOLLAMA_URL=https://${domain}/llm\nOLLAMA_API_KEY=${llm}\nOLLAMA_MODEL=${model}\nLLM_CONCURRENCY=1\nLLM_MAX_PENDING=4\n`,
    { mode: 0o600, flag: 'wx' },
  );
  writeFileSync(
    workerFile,
    `WORKER_DOMAIN=${domain}\nACME_EMAIL=YOUR_EMAIL\nVOICE_SERVICE_TOKEN=${voice}\nOLLAMA_API_KEY=${llm}\nOLLAMA_MODEL=${model}\nOLLAMA_IMAGE=ollama/ollama:latest\n`,
    { mode: 0o600, flag: 'wx' },
  );
  console.log(
    `Created ${appFile} and ${workerFile} with matching random worker secrets (values hidden). Fill the domain/email, then run deploy:check. Both files are ignored by git.`,
  );
}
