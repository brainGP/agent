import test from 'node:test';
import assert from 'node:assert/strict';
import { launchTestServer } from '../scripts/test-support/http-harness.mjs';

test('new accounts receive durable onboarding while returning accounts keep saved preferences', async () => {
  const app = await launchTestServer();
  try {
    const user = await app.login();
    const request = (path, method = 'GET', data) => app.request(path, method, data, user.cookie);
    const settings = (await request('/api/settings')).data;
    assert.equal(settings.onboardingComplete, false);
    const saved = await request('/api/settings', 'PUT', {
      ...settings,
      timezone: 'Asia/Hovd',
      dayStart: 480,
      breakMinutes: 5,
      onboardingComplete: true,
    });
    assert.equal(saved.status, 200);
    await app.restart();
    assert.equal((await request('/api/settings')).data.onboardingComplete, true);
    const returning = await app.login();
    const after = (await app.request('/api/settings', 'GET', undefined, returning.cookie)).data;
    assert.equal(after.timezone, 'Asia/Hovd');
    assert.equal(after.dayStart, 480);
    assert.equal(after.breakMinutes, 5);
    assert.equal(after.onboardingComplete, true);
    const other = await app.login('onboarding-second');
    const defaults = (await app.request('/api/settings', 'GET', undefined, other.cookie)).data;
    assert.equal(defaults.onboardingComplete, false);
    const skipped = await app.request(
      '/api/settings',
      'PUT',
      { ...defaults, onboardingComplete: true },
      other.cookie,
    );
    assert.equal(skipped.data.dayStart, 540);
    assert.equal(skipped.data.breakMinutes, 10);
    assert.equal(skipped.data.onboardingComplete, true);
  } finally {
    await app.close();
  }
});

test('response feedback persists issue details, revokes rejected examples and stays account scoped', async () => {
  const app = await launchTestServer();
  try {
    const user = await app.login();
    const request = (path, method = 'GET', data) => app.request(path, method, data, user.cookie);
    let plan = (await request('/api/conversations', 'POST', { date: '2026-11-22' })).data;
    const path = `/api/conversations/${plan.id}`;
    plan = (
      await request(`${path}/messages`, 'POST', {
        text: '10 цагт ном унших',
        revision: plan.revision,
      })
    ).data;
    const messageId = plan.messages.at(-1).id;
    plan = (
      await request(`${path}/feedback`, 'POST', {
        rating: 'helpful',
        messageId,
        revision: plan.revision,
      })
    ).data;
    assert.equal(plan.feedback[messageId].rating, 'helpful');
    assert((await request('/api/export')).data.learningExamples.some((item) => item.accepted));
    const preferences = (await request('/api/settings')).data;
    await request('/api/settings', 'PUT', { ...preferences, learningEnabled: false });
    plan = (
      await request(`${path}/feedback`, 'POST', {
        rating: 'unhelpful',
        messageId,
        issue: 'timing',
        comment: 'Цагийг буруу ойлгосон',
        revision: plan.revision,
      })
    ).data;
    assert.equal(plan.feedback[messageId].needsReview, true);
    assert.equal(plan.feedback[messageId].issue, 'timing');
    assert.equal(plan.feedback[messageId].comment, 'Цагийг буруу ойлгосон');
    assert.equal(plan.feedback[messageId].userMessageId, plan.messages[0].id);
    assert((await request('/api/export')).data.learningExamples.every((item) => !item.accepted));
    assert.equal(
      (
        await request(`${path}/feedback`, 'POST', {
          rating: 'helpful',
          messageId: plan.messages[0].id,
          revision: plan.revision,
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await request(`${path}/feedback`, 'POST', {
          rating: 'unhelpful',
          messageId,
          issue: 'unknown',
          revision: plan.revision,
        })
      ).status,
      400,
    );
    plan = (
      await request(`${path}/messages`, 'POST', {
        text: '11 цагт дасгал хийх',
        revision: plan.revision,
      })
    ).data;
    assert.equal(plan.feedback[plan.messages.at(-1).id], undefined);
    assert.equal(plan.feedback[messageId].rating, 'unhelpful');
    await app.restart();
    assert.equal((await request(path)).data.feedback[messageId].needsReview, true);
    const other = await app.login('feedback-second');
    assert.equal(
      (
        await app.request(
          `${path}/feedback`,
          'POST',
          { rating: 'helpful', messageId },
          other.cookie,
        )
      ).status,
      404,
    );
  } finally {
    await app.close();
  }
});
