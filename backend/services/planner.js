import { randomUUID } from 'node:crypto';
import {
  normalizeMongolian,
  splitTasks,
  activityFor,
  extractTime,
  extractDuration,
  taskTitle,
  socialIntent,
} from './mongolian.js';
import { overlaps, formatTime, timeLabel } from './task-time.js';
import { resolvePlanDate } from './plan-date.js';

export const PLANNER_VERSION = 'mongolian-rules-v6';

export function planFromText(text, previous = [], context = {}) {
  const dateRequest = resolvePlanDate(text, context);
  const normalized = dateRequest.command;
  const breakMinutes = context.breakMinutes ?? 10;
  const interpretation = { engine: PLANNER_VERSION, normalized, assumptions: [] };
  const result = (reply, tasks = previous, intent = 'clarify') => ({
    reply,
    tasks,
    interpretation: { ...interpretation, intent },
  });
  const clauses = splitTasks(normalized);
  const social = clauses.map(socialIntent);
  if (social.length && social.every(Boolean)) {
    const kind = social.includes('social') ? 'social' : social[0];
    return result(
      kind === 'social'
        ? `${social.includes('greeting') ? 'Сайн уу! ' : ''}Сайхан үг байна. Юугаар туслах вэ?`
        : kind === 'gratitude'
          ? 'Зүгээр дээ! Дараагийн ажлаа төлөвлөхөд бэлэн байна.'
          : 'Сайн уу! Юугаар туслах вэ? Хуваарь гаргах бол хийх ажил, эхлэх цагаа хэлээрэй.',
      previous,
      kind,
    );
  }
  if (/\d+\s*(?:цагийн|минутын)\s*дараа/u.test(normalized))
    return result(
      'Яг хэдэн цагт эхлэхийг хэлээрэй. Жишээ нь: “11 цагт” гэж тодруулбал зөв байрлуулна.',
    );
  if (
    /(?:өдөр бүр|долоо хоног бүр|даваа бүр|мягмар бүр|лхагва бүр|пүрэв бүр|баасан бүр)/u.test(
      normalized,
    )
  )
    return result(
      'Давтагдах хуваарийг одоогоор үүсгэхгүй. Нэг өдрийн огноогоо сонгоод ажлаа оруулаарай.',
    );
  if (dateRequest.ambiguous) return result(dateRequest.question);
  if (dateRequest.explicit && context.date !== dateRequest.date)
    return result(
      `Энэ ажлыг ${dateRequest.date || 'өөр өдөр'} өдрийн төлөвлөгөөнд оруулна.`,
      previous,
      'clarify',
    );
  const editing = /(?:болго|өөрчил|шилжүүл|биш|хойшлуул)/u.test(normalized);
  const removing = /(?:устга|хасаар|хасах|цуцал|хэрэггүй|(?<![\p{L}])хас(?![\p{L}]))/u.test(
    normalized,
  );
  const completing = /(?:дууссан|дууслаа|дуусгалаа)/u.test(normalized);
  if ((editing || removing || completing) && splitTasks(normalized).length > 1)
    return result(
      'Нэмэх, засах, хасах хүсэлтээ тус тусад нь илгээнэ үү. Аль ажлыг өөрчлөхийг нэг өгүүлбэрээр тодруулбал зөв засна.',
    );
  const query =
    /(?:хуваар|хэдэн ажил|юу хийх|ямар ажил|хэзээ|хэдээс)/u.test(normalized) &&
    /(?:харуул|харах|юу|хэдэн|хэзээ|хэдээс|вэ|\?)/u.test(normalized);
  if (query && !editing && !removing)
    return result(
      previous.length
        ? previous
            .map((t) => `${timeLabel(t)} · ${t.title}${t.done ? ' (дууссан)' : ''}`)
            .join('\n')
        : 'Одоогоор хуваарь хоосон байна. Хийх зүйл, цагаа хэлээрэй.',
      previous,
      'query',
    );

  if (
    editing ||
    removing ||
    completing ||
    /^(?:тэр|энэ|түүнийг|сүүлийн|эхний)(?![\p{L}])/u.test(normalized)
  ) {
    const activity = activityFor(normalized);
    let matches = activity
      ? previous.filter(
          (t) =>
            activity.patterns.some((p) => normalizeMongolian(t.title).includes(p)) ||
            t.title === activity.title,
        )
      : [];
    if (/эхний/u.test(normalized)) matches = previous.slice(0, 1);
    if (
      /сүүлийн|^тэр|^энэ|^түүнийг/u.test(normalized) ||
      (!matches.length && previous.length === 1)
    )
      matches = previous.slice(-1);
    if (!matches.length)
      return result('Өөрчлөх ажлаа олсонгүй. Ажлын нэр болон шинэ цагаа хэлээрэй.');
    if (matches.length > 1)
      return result(
        `“${matches[0].title}” гэсэн ${matches.length} ажил байна. Аль цагийн ажлыг өөрчлөх вэ? Интерфейсээс сонгож засаж болно.`,
      );
    const task = matches[0];
    if (removing)
      return result(
        `“${task.title}” ажлыг хуваариас хаслаа.`,
        previous.filter((t) => t.id !== task.id),
        'remove',
      );
    if (completing)
      return result(
        `“${task.title}” ажлыг дууссанаар тэмдэглэлээ.`,
        previous.map((t) => (t.id === task.id ? { ...t, done: true } : t)),
        'complete',
      );
    const timing = extractTime(normalized),
      duration = extractDuration(timing.rest);
    if (timing.invalid)
      return result(
        'Эхлэх/дуусах цаг буруу байна. Жишээ нь “10 цагаас 11 цаг хүртэл” гэж хэлээрэй.',
      );
    if (timing.start === null && duration.minutes === null)
      return result(
        'Шинэ эхлэх цаг эсвэл хугацаагаа хэлээрэй. “10 цагт болго” эсвэл “30 минут болго” гэж болно.',
      );
    if (
      !timing.explicit &&
      /цаг\s*(?:болго|биш)/u.test(normalized) &&
      !/үргэлж|хугацаа/u.test(normalized)
    )
      return result(
        'Эхлэх цагийг өөрчлөх үү, үргэлжлэх хугацааг өөрчлөх үү? “10 цагт болго” эсвэл “хугацааг 1 цаг болго” гэж тодруулна уу.',
      );
    const start = timing.start ?? task.start,
      minutes = timing.minutes ?? duration.minutes ?? task.minutes;
    if (minutes !== null && (minutes < 5 || minutes > 480 || start + minutes > 1440))
      return result('Хугацаа 5–480 минут, дуусах цаг нь шөнө дундаас өмнө байх ёстой.');
    const conflict = previous.find((t) => t.id !== task.id && overlaps(start, minutes, t));
    if (conflict)
      return result(
        `“${conflict.title}” (${timeLabel(conflict)}) ажилтай давхцаж байна. Аль цагт шилжүүлэх вэ?`,
      );
    const updated = {
      ...task,
      start,
      minutes,
      durationSource:
        minutes === null
          ? 'unknown'
          : duration.minutes !== null || timing.minutes !== null
            ? 'explicit'
            : task.durationSource,
    };
    return result(
      `“${task.title}” ажлыг ${timeLabel(updated)}${minutes === null ? '' : ` (${minutes} минут)`} болголоо.`,
      previous.map((t) => (t.id === task.id ? updated : t)).sort((a, b) => a.start - b.start),
      'update',
    );
  }
  if (
    /\?|(?:яаж|яагаад|ойлгосонгүй|чадах уу|болох уу)/u.test(
      clauses.filter((s) => !socialIntent(s)).join(' '),
    ) &&
    !/(?:нэмж|төлөвлөж|гаргаж)/u.test(normalized)
  )
    return result(
      'Би өдрийн ажлын цаг, хугацааг цэгцэлнэ. “9 цагаас биеийн тамиртай”, “тэрийг 10 цагт болго” гэж хэлж болно.',
    );

  const parts = clauses.filter(
    (s) => !socialIntent(s) && !/^(?:би|надад|өнөөдөр|маргааш)$/u.test(s),
  );
  const tasks = [...previous],
    added = [],
    notes = [];
  let cursor = previous.length
    ? previous.some((t) => t.minutes === null)
      ? null
      : Math.max(...previous.map((t) => t.start + t.minutes)) + breakMinutes
    : (context.dayStart ?? 540);
  for (const part of parts) {
    if (
      /(?:хичээлгүй|ажилгүй|явахгүй|хийхгүй|тамиргүй|байхгүй|[\p{L}]+хгүй)(?![\p{L}])/u.test(part)
    ) {
      notes.push(
        'Хийхгүй гэж хэлсэн ажлыг нэмсэнгүй. Өмнөх ажлыг хасах бол нэрийг нь хэлээд “хас” гэж бичээрэй.',
      );
      continue;
    }
    if (/(?:хэрэв|магадгүй|боломжтой бол)(?![\p{L}])/u.test(part)) {
      notes.push(
        `“${part.slice(0, 70)}” нь нөхцөлтэй хүсэлт байна. Хуваарьт нэмэх эсэхээ тодруулна уу.`,
      );
      continue;
    }
    if (
      /^(?:эдгээрийг|дээрхийг|дээрх ажлуудыг|эдгээр ажлуудыг|энэ бүхнийг|(?:өнөөдрийн )?хуваар(?:ийг|ь))/u.test(
        part,
      ) &&
      /(?:төлөвлө|нэм|гарга)/u.test(part) &&
      !extractTime(part).explicit
    )
      continue;
    if (tasks.length >= 100) {
      notes.push('Нэг өдөрт 100 хүртэл ажил нэмнэ.');
      break;
    }
    const timing = extractTime(part),
      duration = extractDuration(timing.rest),
      activity = activityFor(part);
    if (timing.invalid) {
      notes.push('Цаг буруу байна. 00:00–23:59 дотор, дуусах цагаа эхлэх цагаас хойш өгнө үү.');
      continue;
    }
    const title = taskTitle(duration.rest, activity);
    if (
      !title ||
      (!activity &&
        !timing.explicit &&
        duration.minutes === null &&
        !/(?:хийх|хийнэ|очих|орно|авах|бичих|явна)/u.test(part))
    ) {
      notes.push(`“${part.slice(0, 70)}” хэсгээс хийх ажлыг тодорхой ойлгосонгүй.`);
      continue;
    }
    const minutes = timing.minutes ?? duration.minutes ?? null;
    if (minutes !== null && (minutes < 5 || minutes > 480)) {
      notes.push(`“${title}” ажлын хугацааг 5–480 минутын хооронд өгнө үү.`);
      continue;
    }
    let start = timing.start ?? cursor;
    if (start === null) {
      notes.push(
        `“${title}” ажлыг хэдэн цагт эхлэх вэ? Өмнөх ажлын дуусах цаг тодорхойгүй тул дараагийн цагийг таахгүй.`,
      );
      continue;
    }
    if (!timing.explicit)
      for (const existing of [...tasks].sort((a, b) => a.start - b.start))
        if (overlaps(start, minutes, existing))
          start =
            existing.minutes === null
              ? existing.start + 1
              : existing.start + existing.minutes + breakMinutes;
    const conflict = tasks.find((t) => overlaps(start, minutes, t));
    if (conflict) {
      notes.push(
        `${formatTime(start)} цаг нь “${conflict.title}” (${timeLabel(conflict)}) ажилтай давхцаж байна. Эхлэх цагийг тань өөрчлөөгүй; өөр цаг хэлээрэй.`,
      );
      continue;
    }
    if (minutes !== null && start + minutes > 1440) {
      notes.push(
        `“${title}” ажил өнөөдрийн үлдсэн цагт багтахгүй. Өөр өдөр эсвэл богино хугацаа сонгоорой.`,
      );
      continue;
    }
    const task = {
      id: randomUUID(),
      title,
      start,
      minutes,
      category: activity?.category ?? 'personal',
      done: false,
      durationSource: minutes === null ? 'unknown' : 'explicit',
    };
    tasks.push(task);
    added.push(task);
    cursor = minutes === null ? null : start + minutes + breakMinutes;
    if (!timing.explicit)
      interpretation.assumptions.push({ taskId: task.id, field: 'start', value: start });
  }
  const uniqueNotes = [...new Set(notes)];
  interpretation.notes = uniqueNotes;
  interpretation.addedTaskIds = added.map((task) => task.id);
  const lines = added.map((task) => `${timeLabel(task)} · ${task.title}`);
  if (added.length) {
    if (interpretation.assumptions.some((a) => a.field === 'start'))
      lines.push('Эхлэх цаг хэлээгүй ажлыг хуваарийн дараагийн сул цагт байрлууллаа.');
  }
  return result(
    [
      ...lines,
      ...uniqueNotes,
      ...(uniqueNotes.some((note) => note.includes('хэсгээс хийх ажлыг'))
        ? ['Хийх ажил, эхлэх цагийг нь тодруулна уу. Жишээ: “11 цагт багш руу залгах”.']
        : []),
    ].join('\n') || 'Хийх ажил, эхлэх цагаа хэлээрэй. Жишээ: “Би 9 цагаас биеийн тамиртай”.',
    tasks.sort((a, b) => a.start - b.start),
    added.length ? 'add' : 'clarify',
  );
}
