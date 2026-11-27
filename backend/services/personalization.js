import {
  normalizeMongolian,
  extractTime,
  extractDuration,
  taskTitle,
  splitTasks,
} from './mongolian.js';
import { resolvePlanDate } from './plan-date.js';
import { timeLabel } from './task-time.js';
import { validLearningPair } from './learning-quality.js';
function fingerprint(text, context) {
  const { command } = resolvePlanDate(text, context);
  if (splitTasks(command).length !== 1) return '';
  const timing = extractTime(command),
    duration = extractDuration(timing.rest);
  return normalizeMongolian(taskTitle(duration.rest, null));
}
// Reuse only an explicitly corrected/approved single-task title for the same
// wording. Never transfer a previous example's clock time or duration.
export function personalizePlan(result, text, context) {
  if (context.learningEnabled === false) return result;
  const added = result.interpretation.addedTaskIds || [];
  if (result.interpretation.intent !== 'add' || added.length !== 1) return result;
  const key = fingerprint(text, context);
  if (!key) return result;
  const example = (context.examples || []).find(
    (item) =>
      item.accepted !== false &&
      ['correction', 'feedback'].includes(item.source) &&
      validLearningPair(item.text, item.tasks) &&
      item.tasks?.length === 1 &&
      fingerprint(item.text, context) === key,
  );
  const savedTitle = example?.tasks[0].title?.trim();
  // Old positive ratings may contain spellings fixed by a newer lexicon.
  // Preserve explicit human corrections, but refresh generated/approved titles.
  const title =
    example?.source === 'feedback' && savedTitle
      ? taskTitle(normalizeMongolian(savedTitle), null)
      : savedTitle;
  if (!title || title.length > 180) return result;
  const task = result.tasks.find((task) => task.id === added[0]);
  if (!task || task.title === title) return result;
  return {
    ...result,
    tasks: result.tasks.map((item) => (item.id === task.id ? { ...item, title } : item)),
    reply: result.reply.replace(
      `${timeLabel(task)} · ${task.title}`,
      `${timeLabel(task)} · ${title}`,
    ),
    interpretation: {
      ...result.interpretation,
      personalized: true,
      personalization: 'accepted-title-example',
    },
  };
}
