import test from 'node:test';
import { launchTestServer } from '../scripts/test-support/http-harness.mjs';
import { verifyDateWorkflow } from '../scripts/test-support/date-workflow.mjs';
test('dated commands route atomically and retry without duplicating work', async () => {
  const app = await launchTestServer();
  try {
    await verifyDateWorkflow(app);
  } finally {
    await app.close();
  }
});
