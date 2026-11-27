export const FEEDBACK_ISSUES = ['understanding', 'timing', 'missing-task', 'other'];

export function feedbackByMessage(payloads) {
  const result = {};
  for (const payload of payloads) {
    if (payload.messageId && ['helpful', 'unhelpful'].includes(payload.rating))
      result[payload.messageId] = payload;
  }
  return result;
}
