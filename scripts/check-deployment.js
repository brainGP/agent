import { deploymentProblems } from '../backend/deployment-check.js';
import { mongoConnection } from '../backend/storage/connection.js';

const envFile = process.argv.find((arg) => arg.startsWith('--env='))?.slice(6);
try {
  process.loadEnvFile(envFile || '.env');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const errors = deploymentProblems(process.env);
if (errors.length) {
  console.error('Deployment configuration needs:');
  for (const name of errors) console.error(`- ${name}`);
  process.exitCode = 1;
} else if (!process.argv.includes('--online'))
  console.log('Environment structure is valid. Run with --online to check database and workers.');
else {
  if (process.env.SERVICE_MODE === 'frontend' || process.env.BACKEND_URL) {
    try {
      const ready = await fetch(new URL('/health/ready', process.env.BACKEND_URL), {
        signal: AbortSignal.timeout(10000),
      });
      const auth = await fetch(new URL('/api/auth/session', process.env.BACKEND_URL), {
        headers: {
          'x-api-proxy-token': process.env.API_PROXY_TOKEN,
          'x-forwarded-host': 'preflight.test',
        },
        signal: AbortSignal.timeout(10000),
      });
      const denied = await fetch(new URL('/api/auth/session', process.env.BACKEND_URL), {
        signal: AbortSignal.timeout(10000),
      });
      if (!ready.ok || !auth.ok || denied.status !== 401)
        throw new Error('Backend unavailable or unprotected');
      console.log('Backend readiness and proxy access protection verified.');
    } catch (error) {
      console.error(`Backend check failed (${error.name}). Check endpoint/token configuration.`);
      process.exitCode = 1;
    }
  } else {
    const { MongoClient } = await import('mongodb');
    const client = new MongoClient(mongoConnection(), {
      serverSelectionTimeoutMS: 8000,
      maxPoolSize: 1,
    });
    try {
      await client.connect();
      await client.db(process.env.MONGODB_DB || undefined).command({ ping: 1 });
      console.log('MongoDB reachable.');
      const voice = await fetch(`${process.env.VOICE_SERVICE_URL.replace(/\/$/, '')}/health`, {
        headers: { Authorization: `Bearer ${process.env.VOICE_SERVICE_TOKEN}` },
        signal: AbortSignal.timeout(10000),
      });
      const health = await voice.json();
      if (!voice.ok || !health.ready || health.language !== 'mn' || health.version !== 2)
        throw new Error('Voice worker not ready');
      console.log('Mongolian voice worker ready.');
      const url = process.env.OLLAMA_URL.replace(/\/$/, '');
      const tags = await fetch(`${url}/api/tags`, {
        headers: { Authorization: `Bearer ${process.env.OLLAMA_API_KEY}` },
        signal: AbortSignal.timeout(10000),
      });
      const models = await tags.json();
      if (
        !tags.ok ||
        !models.models?.some(
          (item) =>
            item.name === process.env.OLLAMA_MODEL || item.model === process.env.OLLAMA_MODEL,
        )
      )
        throw new Error('LLM model not installed');
      console.log('Authenticated LLM worker ready.');
      const denied = await fetch(`${url}/api/tags`, { signal: AbortSignal.timeout(10000) });
      if (denied.status !== 401) throw new Error('LLM worker must reject unauthenticated requests');
      console.log('LLM access protection verified.');
    } catch (error) {
      console.error(
        `Deployment check failed (${error.code || error.name}). Check database/worker configuration; no credentials are logged.`,
      );
      process.exitCode = 1;
    } finally {
      await client.close();
    }
  }
}
