import { normalizeMongolian } from './mongolian.js';
const valid = (date) =>
  typeof date === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(date) &&
  !isNaN(Date.parse(`${date}T12:00:00Z`)) &&
  new Date(`${date}T12:00:00Z`).toISOString().slice(0, 10) === date;
function offset(date, days) {
  if (!valid(date)) return null;
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}
const weekdays = { даваа: 1, мягмар: 2, лхагва: 3, пүрэв: 4, баасан: 5, бямба: 6, ням: 0 };
export function resolvePlanDate(text, { date, today } = {}) {
  let command = normalizeMongolian(text);
  const matches = [];
  const take = (pattern, resolve) => {
    command = command.replace(pattern, (phrase, ...parts) => {
      matches.push(resolve(phrase, parts));
      return ' ';
    });
  };
  take(/(?<![\p{L}\d])(\d{4}-\d{2}-\d{2})(?![\p{L}\d])/gu, (_p, parts) =>
    valid(parts[0]) ? parts[0] : null,
  );
  take(/(?<![\p{L}])нөгөөдр(?:ийн|өөс)(?![\p{L}])|(?<![\p{L}])нөгөөдөр(?![\p{L}])/gu, () =>
    offset(today, 2),
  );
  take(/(?<![\p{L}])маргааш(?:ийн)?(?![\p{L}])/gu, () => offset(today, 1));
  take(/(?<![\p{L}])өнөөдр(?:ийн|өөс)(?![\p{L}])|(?<![\p{L}])өнөөдөр(?![\p{L}])/gu, () =>
    valid(today) ? today : null,
  );
  take(/(?<![\p{L}])өчигдөр(?![\p{L}])/gu, () => offset(today, -1));
  take(/(?<![\p{L}])(?:тэр|энэ|тухайн)\s+өд(?:өр|рийн)(?![\p{L}])/gu, () =>
    valid(date) ? date : null,
  );
  take(/(?<![\p{L}])дараагийн\s+өдөр(?![\p{L}])/gu, () => offset(date || today, 1));
  take(/(?<![\d])(\d{1,3})\s*(?:хоногийн|өдрийн)\s+дараа(?![\p{L}])/gu, (_p, parts) =>
    +parts[0] >= 1 && +parts[0] <= 365 ? offset(today, +parts[0]) : null,
  );
  const weekdayDate = (word, next) => {
    if (!valid(today)) return null;
    const day = new Date(`${today}T12:00:00Z`).getUTCDay();
    let distance = (weekdays[word] - day + 7) % 7;
    if (next && !distance) distance = 7;
    return offset(today, distance);
  };
  // Require a date cue: Ням can also be a person's name.
  take(
    /(?<![\p{L}])(ирэх|дараа|энэ)\s+(даваа|мягмар|лхагва|пүрэв|баасан|бямба|ням)(?:\s*гараг(?:т|ийн)?)?(?![\p{L}]|\s+бүр)/gu,
    (_p, parts) => weekdayDate(parts[1], parts[0] !== 'энэ'),
  );
  take(
    /(?<![\p{L}])(даваа|мягмар|лхагва|пүрэв|баасан|бямба|ням)\s*гараг(?:т|ийн)?(?![\p{L}]|\s+бүр)/gu,
    (_p, parts) => weekdayDate(parts[0], false),
  );
  const unique = [...new Set(matches.filter(Boolean))];
  const ambiguous = matches.includes(null) || unique.length > 1;
  return {
    date: ambiguous ? null : unique[0] || date || null,
    explicit: matches.length > 0,
    ambiguous,
    command: command.replace(/\s+/g, ' ').trim(),
    question: ambiguous ? 'Аль өдөрт оруулах вэ? Нэг өдрийн ажлуудаа нэг хүсэлтээр хэлээрэй.' : '',
  };
}
