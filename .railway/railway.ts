import { defineRailway, preserve, project, service } from 'railway/iac';

// Connect the GitHub source in Railway first; keep credentials in its UI.
export default defineRailway(() => {
  const app = service('api-planner', {
    start: 'node scripts/start-service.js',
    healthcheck: '/health/ready',
    healthcheckTimeout: 120,
    replicas: 1,
    env: {
      NODE_ENV: 'production',
      SERVICE_MODE: preserve(),
      REQUIRE_SHARED_DB: '1',
      GOOGLE_CLIENT_ID: preserve(),
      MONGO_URL: preserve(),
      VOICE_SERVICE_URL: preserve(),
      VOICE_SERVICE_TOKEN: preserve(),
      OLLAMA_URL: preserve(),
      OLLAMA_API_KEY: preserve(),
      OLLAMA_MODEL: 'qwen3.5:2b',
    },
  });
  return project('api-planner', { resources: [app] });
});
