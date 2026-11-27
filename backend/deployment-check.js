import { mongoConnection } from './storage/connection.js';

const placeholder = (value) =>
  !value || /REPLACE_|YOUR_|USERNAME|PASSWORD|\.example(?:\/|$)/i.test(value);
function httpsEndpoint(value) {
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !['localhost', '127.0.0.1', '0.0.0.0', '[::1]'].includes(url.hostname) &&
      !placeholder(value)
    );
  } catch {
    return false;
  }
}
export function deploymentProblems(env) {
  const errors = [];
  const mode = env.SERVICE_MODE || (env.BACKEND_URL ? 'frontend' : 'combined');
  if (!['combined', 'api', 'frontend'].includes(mode)) errors.push('SERVICE_MODE');
  if (mode === 'api' || mode === 'frontend') {
    if (placeholder(env.API_PROXY_TOKEN) || env.API_PROXY_TOKEN.length < 32)
      errors.push('API_PROXY_TOKEN (random secret, minimum 32 characters)');
  }
  if (mode === 'frontend') {
    if (!httpsEndpoint(env.BACKEND_URL)) errors.push('BACKEND_URL (HTTPS backend origin)');
    else {
      const url = new URL(env.BACKEND_URL);
      if (url.pathname !== '/' || url.search || url.hash)
        errors.push('BACKEND_URL (origin only, no path)');
    }
    return errors;
  }
  if (env.BACKEND_URL) errors.push('BACKEND_URL belongs only on the frontend service');
  if (
    placeholder(env.GOOGLE_CLIENT_ID) ||
    !env.GOOGLE_CLIENT_ID.endsWith('.apps.googleusercontent.com')
  )
    errors.push('GOOGLE_CLIENT_ID');
  let uri;
  try {
    uri = mongoConnection(env);
  } catch {
    errors.push('MONGODB_URI / MONGO_URL conflict');
  }
  if (placeholder(uri) || !/^mongodb(?:\+srv)?:\/\//.test(uri || ''))
    errors.push('MONGODB_URI or MONGO_URL (hosted MongoDB replica set)');
  for (const key of ['VOICE_SERVICE_URL', 'OLLAMA_URL'])
    if (!httpsEndpoint(env[key])) errors.push(`${key} (public HTTPS worker URL)`);
  for (const key of ['VOICE_SERVICE_TOKEN', 'OLLAMA_API_KEY'])
    if (placeholder(env[key]) || env[key].length < 32)
      errors.push(`${key} (random secret, minimum 32 characters)`);
  if (env.VOICE_SERVICE_TOKEN && env.VOICE_SERVICE_TOKEN === env.OLLAMA_API_KEY)
    errors.push('Worker secrets must differ');
  if (placeholder(env.OLLAMA_MODEL)) errors.push('OLLAMA_MODEL');
  return errors;
}
