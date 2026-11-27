import { repository as repo } from '../repository.js';
import { understandAndPlan } from './language-model.js';
import { overlaps } from './task-time.js';
import { resolvePlanDate } from './plan-date.js';
import { MESSAGE_MAX_LENGTH } from '../../shared/planner-limits.js';
import { FEEDBACK_ISSUES } from './response-feedback.js';
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
export function assertRevision(current, revision) {
  if (revision !== undefined && revision !== current.revision)
    throw fail('Хуваарь өөрчлөгдсөн байна. Шинэчлээд дахин оролдоорой.', 409);
}
export async function submitMessage(owner, current, { text, inputMode, revision, requestKey }) {
  if (typeof text !== 'string' || !text.trim() || text.length > MESSAGE_MAX_LENGTH)
    throw fail(`1–${MESSAGE_MAX_LENGTH} тэмдэгт бичнэ үү.`);
  if (
    requestKey !== undefined &&
    (typeof requestKey !== 'string' || !/^[a-zA-Z0-9_-]{8,80}$/.test(requestKey))
  )
    throw fail('Хүсэлтийн түлхүүр буруу байна.');
  if (requestKey) {
    const replay = await repo.requestResult(owner, current.id, requestKey);
    if (replay) return replay;
  }
  assertRevision(current, revision);
  const settings = await repo.settings(owner);
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: settings.timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const requested = resolvePlanDate(text, { date: current.date, today });
  const crossDay = !requested.ambiguous && requested.date && requested.date !== current.date;
  const newBlank =
    !current.messages.length && !current.tasks.length && current.title === 'Шинэ төлөвлөгөө';
  const crossEdit =
    crossDay && /(?:болго|өөрчил|шилжүүл|устга|хас|дууссан)/u.test(requested.command);
  // Date edits on an existing task require a dedicated move workflow; never
  // reinterpret a pronoun against an unrelated day's tasks.
  const target =
    crossDay && !newBlank && !crossEdit ? await repo.findByDate(owner, requested.date) : current;
  const targetDate = crossDay && !crossEdit ? requested.date : current.date;
  const previous = crossDay && newBlank ? [] : target?.tasks || [];
  const result = crossEdit
    ? {
        tasks: current.tasks,
        reply:
          'Өөр өдрийн ажлыг өөрчлөх бол тухайн өдрийн төлөвлөгөөг нээгээд ажлын нэр, шинэ цагаа хэлээрэй. Шинээр нэмэх бол “маргааш 12 цагт ном унших” гэж бичээрэй.',
        interpretation: { engine: 'date-routing', intent: 'clarify' },
      }
    : await understandAndPlan(text, previous, {
        date: targetDate,
        today,
        ...settings,
        messages: target?.messages || [],
        examples: await repo.examples(owner),
      });
  const changedDay = crossDay && !crossEdit && result.interpretation.intent !== 'clarify';
  return repo.transaction(async () => {
    if (requestKey) {
      const replay = await repo.requestResult(owner, current.id, requestKey);
      if (replay) return replay;
    }
    if (!(await repo.bump(owner, current.id, current.revision)))
      throw fail('Хуваарь өөрчлөгдсөн байна. Шинэчлээд дахин илгээнэ үү.', 409);
    let destination = current;
    if (changedDay && newBlank) {
      await repo.date(current.id, targetDate);
      destination = { ...current, date: targetDate };
    } else if (changedDay) {
      destination = target || (await repo.create(owner, targetDate));
      if (!(await repo.bump(owner, destination.id, destination.revision)))
        throw fail('Тухайн өдрийн хуваарь өөрчлөгдсөн байна. Дахин илгээнэ үү.', 409);
    }
    const reply = changedDay
      ? `${targetDate} өдрийн төлөвлөгөөнд орууллаа.\n${result.reply}`
      : result.reply;
    await repo.message(destination.id, 'user', text, inputMode === 'voice' ? 'voice' : 'text');
    await repo.message(destination.id, 'assistant', reply);
    await repo.event(destination.id, 'interpretation', {
      ...result.interpretation,
      requestedDate: requested.date,
      date: destination.date,
      routedFrom: destination.id !== current.id ? current.id : null,
    });
    // A rejected cross-day command is a clarification, not a replacement of
    // the current day's tasks with the target day's snapshot.
    await repo.saveTasks(destination.id, changedDay || !crossDay ? result.tasks : current.tasks);
    await repo.saveDraft(owner, current.id, '');
    if (destination.id !== current.id)
      await repo.event(current.id, 'date_route', {
        targetId: destination.id,
        date: targetDate,
        requestKey,
      });
    if (!destination.messages.length && destination.title === 'Шинэ төлөвлөгөө') {
      const names = result.tasks
        .slice(0, 2)
        .map((task) => task.title)
        .join(' · ');
      await repo.title(
        destination.id,
        names ? `${names}${result.tasks.length > 2 ? ` +${result.tasks.length - 2}` : ''}` : text,
      );
    }
    if (requestKey) await repo.markRequest(current.id, requestKey, destination.id);
    return repo.get(owner, destination.id);
  });
}

export async function editTask(owner, current, data) {
  assertRevision(current, data.revision);
  const task = current.tasks.find((t) => t.id === data.id);
  if (!task) throw fail('Ажил олдсонгүй.');
  const updated = { ...task };
  if (data.done !== undefined) {
    if (typeof data.done !== 'boolean') throw fail('Төлөв буруу байна.');
    updated.done = data.done;
  }
  if (data.title !== undefined) {
    if (typeof data.title !== 'string' || !data.title.trim() || data.title.length > 180)
      throw fail('Ажлын нэр 1–180 тэмдэгт байна.');
    updated.title = data.title.trim();
  }
  if (data.start !== undefined) {
    if (!Number.isInteger(data.start) || data.start < 0 || data.start > 1439)
      throw fail('Эхлэх цаг буруу байна.');
    updated.start = data.start;
  }
  if (data.minutes !== undefined) {
    if (
      data.minutes !== null &&
      (!Number.isInteger(data.minutes) || data.minutes < 5 || data.minutes > 480)
    )
      throw fail('Хугацаа 5–480 минут эсвэл хоосон байна.');
    updated.minutes = data.minutes;
    updated.durationSource = data.minutes === null ? 'unknown' : 'explicit';
  }
  if (
    !data.remove &&
    ((updated.minutes !== null && updated.start + updated.minutes > 1440) ||
      current.tasks.some((t) => t.id !== task.id && overlaps(updated.start, updated.minutes, t)))
  )
    throw fail('Хугацаа өөр ажилтай давхцаж байна.');
  return repo.transaction(async () => {
    if (!(await repo.bump(owner, current.id, current.revision)))
      throw fail('Хуваарь өөрчлөгдсөн байна. Шинэчлээд дахин оролдоорой.', 409);
    await repo.event(current.id, 'task_edit', { before: task, changes: data });
    await repo.saveTasks(
      current.id,
      data.remove === true
        ? current.tasks.filter((t) => t.id !== task.id)
        : current.tasks
            .map((t) => (t.id === task.id ? updated : t))
            .sort((a, b) => a.start - b.start),
    );
    const result = await repo.get(owner, current.id);
    if (
      data.minutes !== undefined ||
      data.title !== undefined ||
      data.start !== undefined ||
      data.remove === true
    )
      await repo.learn(owner, result, 'correction');
    return result;
  });
}
export async function saveFeedback(
  owner,
  current,
  { rating, revision, messageId, issue, comment = '' },
) {
  if (!['helpful', 'unhelpful'].includes(rating)) throw fail('Үнэлгээ буруу байна.');
  const latest = [...current.messages].reverse().find((message) => message.role === 'assistant');
  const target = current.messages.find(
    (message) => message.id === (messageId ?? latest?.id) && message.role === 'assistant',
  );
  if (!target) throw fail('Үнэлэх хариу олдсонгүй.');
  if (
    typeof comment !== 'string' ||
    comment.length > 600 ||
    (issue !== undefined && !FEEDBACK_ISSUES.includes(issue))
  )
    throw fail('Саналын мэдээлэл буруу байна.');
  const position = current.messages.findIndex((message) => message.id === target.id);
  const input = current.messages
    .slice(0, position)
    .reverse()
    .find((message) => message.role === 'user');
  assertRevision(current, revision);
  return repo.transaction(async () => {
    // Lock and advance the revision so feedback labels the exact visible plan.
    if (!(await repo.bump(owner, current.id, current.revision)))
      throw fail('Хуваарь өөрчлөгдсөн байна. Шинэчлээд дахин үнэлнэ үү.', 409);
    await repo.event(current.id, 'feedback', {
      rating,
      messageId: target.id,
      userMessageId: input?.id || null,
      issue: rating === 'unhelpful' ? issue || 'other' : null,
      comment: comment.trim(),
      needsReview: rating === 'unhelpful',
    });
    if (rating === 'unhelpful')
      await repo.learn(
        owner,
        { ...current, messages: current.messages.slice(0, position + 1) },
        'feedback',
        false,
      );
    else if (target.id === latest?.id) await repo.learn(owner, current, 'feedback', true);
    return repo.get(owner, current.id);
  });
}
export function validateSettings(data) {
  const value = {
    timezone: data.timezone,
    dayStart: data.dayStart,
    breakMinutes: data.breakMinutes,
    learningEnabled: data.learningEnabled,
    onboardingComplete: data.onboardingComplete === undefined ? true : data.onboardingComplete,
  };
  if (typeof value.timezone !== 'string' || value.timezone.length > 80)
    throw fail('Цагийн бүс буруу байна.');
  try {
    new Intl.DateTimeFormat('en', { timeZone: value.timezone }).format();
  } catch {
    throw fail('Цагийн бүс буруу байна.');
  }
  if (
    !Number.isInteger(value.dayStart) ||
    value.dayStart < 0 ||
    value.dayStart > 1439 ||
    !Number.isInteger(value.breakMinutes) ||
    value.breakMinutes < 0 ||
    value.breakMinutes > 120 ||
    typeof value.learningEnabled !== 'boolean' ||
    typeof value.onboardingComplete !== 'boolean'
  )
    throw fail('Тохиргооны утга буруу байна.');
  if (!Number.isInteger(data.revision) || data.revision < 0)
    throw fail('Тохиргоог шинэчлээд дахин хадгална уу.');
  return value;
}
