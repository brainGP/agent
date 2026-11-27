// Test-only server: verifies real RSA signatures against an ephemeral test key.
// Production uses Google's rotating certificates through verifyIdToken instead.
import { OAuth2Client } from 'google-auth-library';
import { createApplication } from '../backend/index.js';
if (process.env.NODE_ENV !== 'test' || !process.env.AUTH_FIXTURE_PUBLIC_KEY || !process.env.DB_PATH)
  throw new Error('This fixture is for isolated tests only.');
const client = new OAuth2Client();
let frontend;
if (process.env.AUTH_FIXTURE_FRONTEND === '1') {
  const next = (await import('next')).default;
  frontend = next({ dir: 'frontend', dev: false, hostname: '127.0.0.1', quiet: true });
  await frontend.prepare();
}
const app = createApplication(
  {
    clientId: process.env.AUTH_FIXTURE_CLIENT_ID,
    verify: async (credential, audience) => {
      const ticket = await client.verifySignedJwtWithCertsAsync(
        credential,
        { 'local-test-key': process.env.AUTH_FIXTURE_PUBLIC_KEY },
        audience,
        ['https://accounts.google.com'],
      );
      return ticket.getPayload();
    },
  },
  frontend?.getRequestHandler(),
);
app.listen(0, '127.0.0.1', () => console.log(JSON.stringify({ port: app.address().port })));
