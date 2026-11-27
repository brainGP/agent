import { planFromText } from './planner.js';
import { resolvePlanDate } from './plan-date.js';

// Keep raw history, but only label self-contained, fully understood task inputs.
// An entire-day snapshot must not be paired with a message adding just one task.
export function validLearningPair(text, tasks) {
  if (typeof text !== 'string' || !Array.isArray(tasks) || !tasks.length) return false;
  const { command } = resolvePlanDate(text);
  const parsed = planFromText(command);
  return (
    parsed.interpretation.intent === 'add' &&
    !parsed.interpretation.notes?.length &&
    parsed.tasks.length === tasks.length
  );
}
