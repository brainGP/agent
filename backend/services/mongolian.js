import { activities, wordAliases } from '../data/mongolian-lexicon.js';
import { schedulingPhrases, schedulingVerbForms } from '../data/scheduling-vocabulary.js';
import { phraseAliases, taskVerbForms } from '../data/everyday-mongolian.js';

const numberWords = {
  нэг: 1,
  нэгэн: 1,
  хоёр: 2,
  хоёрон: 2,
  гурав: 3,
  гурван: 3,
  дөрөв: 4,
  дөрвөн: 4,
  тав: 5,
  таван: 5,
  зургаа: 6,
  зургаан: 6,
  долоо: 7,
  долоон: 7,
  найм: 8,
  найман: 8,
  ес: 9,
  есөн: 9,
  арав: 10,
  арван: 10,
  хорь: 20,
  хорин: 20,
  гуч: 30,
  гучин: 30,
  дөч: 40,
  дөчин: 40,
  тавь: 50,
  тавин: 50,
  жар: 60,
  жаран: 60,
};
const numberPattern = new RegExp(
  `(?<![\\p{L}])(?:${Object.keys(numberWords).join('|')})(?:\\s+(?:${Object.keys(numberWords).join('|')}))*(?![\\p{L}])`,
  'gu',
);
const inflectedNumbers = {
  нэгээс: 1,
  хоёроос: 2,
  гурваас: 3,
  дөрвөөс: 4,
  таваас: 5,
  зургаагаас: 6,
  долоогоос: 7,
  наймаас: 8,
  есөөс: 9,
  арваас: 10,
};
const suffixes = {
  iig: 'ийг',
  ig: 'ийг',
  iin: 'ийн',
  ii: 'ийн',
  g: 'г',
  tai: 'тай',
  tei: 'тэй',
  gui: 'гүй',
  aas: 'аас',
  ees: 'ээс',
  d: 'д',
  t: 'т',
};
const aliasStems = Object.keys(wordAliases)
  .filter((key) => key.length >= 4 && !wordAliases[key].includes(' '))
  .sort((a, b) => b.length - a.length);

const toLatin = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'yo',
  ж: 'j',
  з: 'z',
  и: 'i',
  й: 'i',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  ө: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ү: 'u',
  ф: 'f',
  х: 'h',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'sh',
  ъ: '',
  ы: 'i',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
};
const phraseGroups = Array.isArray(phraseAliases)
  ? phraseAliases
  : Object.entries(phraseAliases).map(([form, canonical]) => ({ forms: [form], canonical }));
const phrases = [...phraseGroups, ...schedulingPhrases]
  .flatMap(({ forms, canonical }) => forms.map((form) => ({ form, canonical })))
  .sort((a, b) => b.form.length - a.form.length)
  .map(({ form, canonical }) => ({
    canonical,
    pattern: new RegExp(
      `(?<![\\p{L}\\d])${form.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\d])`,
      'gu',
    ),
  }));
function correctPhrases(text) {
  for (const { pattern, canonical } of phrases) text = text.replace(pattern, canonical);
  return text;
}

export function normalizeMongolian(input) {
  let text = input.normalize('NFKC').toLocaleLowerCase('mn').replace(/[–—]/g, '-');
  // Chat shorthand 11t / 11д / 09:30-д means an explicit start, not a duration.
  text = text.replace(/(?<![\d:.])(\d{1,2}(?::\d{2})?)\s*-?\s*[tdтд](?![\p{L}\d])/gu, '$1 цагт');
  text = text.replace(/(\d)(?=[a-zа-яөүё])/gu, '$1 ');
  text = correctPhrases(text);
  text = text.replace(/[a-zöüа-яөүё]+/gu, (word) => {
    if (!/[a-zöü]/u.test(word)) return word;
    const key = word.replace(/[а-яөүё]/gu, (letter) => toLatin[letter] ?? letter);
    if (wordAliases[key]) return wordAliases[key];
    const stem = aliasStems.find(
      (base) => key.startsWith(base) && suffixes[key.slice(base.length)],
    );
    if (stem) return wordAliases[stem] + suffixes[key.slice(stem.length)];
    // Latin vowels are ambiguous in Mongolian chat (u can mean у/ү/ө).
    // Keep unknown words recognizable rather than inventing Cyrillic spelling.
    return word;
  });
  text = correctPhrases(text);
  text = text.replace(/[а-яөүё]+/gu, (word) =>
    inflectedNumbers[word] ? `${inflectedNumbers[word]} цагаас` : word,
  );
  text = text.replace(numberPattern, (phrase) => {
    const values = phrase.split(/\s+/).map((word) => numberWords[word]);
    if (values.length > 2 || (values.length === 2 && (values[0] < 10 || values[1] >= 10)))
      return phrase;
    return String(values.reduce((a, b) => a + b, 0));
  });
  return text
    .replace(/(\d+),(\d+)(?=\s*цаг(?![\p{L}]))/gu, '$1.$2')
    .replace(/[^\S\n]+/g, ' ')
    .trim();
}

export function splitTasks(text) {
  const source = text.replace(/^\s*(?:[-*•]|\d+[.)])\s+/gmu, '');
  const pieces = [];
  const separators = /[,;\n]+|(?<=[.!?])\s+|\s+(?:тэгээд|дараа нь|бас|болон|мөн)\s+/gu;
  let cursor = 0,
    scanned = 0,
    depth = 0;
  for (const match of source.matchAll(separators)) {
    for (; scanned < match.index; scanned++) {
      if ('(['.includes(source[scanned])) depth++;
      if (')]'.includes(source[scanned])) depth = Math.max(0, depth - 1);
    }
    // Commas/connectors inside a task's parenthesized details stay in its title.
    if (depth) continue;
    pieces.push(source.slice(cursor, match.index));
    cursor = match.index + match[0].length;
  }
  pieces.push(source.slice(cursor));
  return pieces
    .flatMap((part) => {
      const starts = [
        ...part.matchAll(
          /(?:(?:өглөө(?:ний)?|орой(?:н)?|өдрийн|шөнө|үдээс хойш)\s+)?\d{1,2}(?::\d{2})?\s*(?:цагаас|цагт)(?![\p{L}])/gu,
        ),
      ];
      const boundaries = [0, ...starts.slice(1).map((match) => match.index), part.length];
      return boundaries
        .slice(0, -1)
        .map((start, index) => part.slice(start, boundaries[index + 1]).trim());
    })
    .filter(Boolean);
}

export function socialIntent(text) {
  const request =
    /(?:төлөвлө|нэм|хийх|хийнэ|явна|явах|залгах|залгана|очих|уулзах|унших|уншина|болго|хас|устга)/u.test(
      text,
    );
  if (extractTime(text).explicit || extractDuration(text).minutes !== null || request) return null;
  if (/(?:хайртай|хайр бай|миний хайраа|дуртай)(?![\p{L}])/u.test(text)) return 'social';
  if (/^(?:сайн уу|сайн байна уу|сну)(?![\p{L}])/u.test(text)) return 'greeting';
  if (/^(?:баярлалаа|маш их баярлалаа|гоё байна)(?![\p{L}])/u.test(text)) return 'gratitude';
  return null;
}

export function activityFor(text) {
  return (
    activities.find((activity) => activity.patterns.some((pattern) => text.includes(pattern))) ||
    null
  );
}

function clock(hour, minute = 0, context = '') {
  let h = Number(hour),
    m = Number(minute);
  if (h > 23 || m > 59 || h < 0 || m < 0) return null;
  if (/(орой|үдээс хойш|өдрийн)/u.test(context) && h >= 1 && h < 12) h += 12;
  if (/шөн/u.test(context) && h === 12) h = 0;
  return h * 60 + m;
}

export function extractTime(text) {
  // Explicit range: 9-10, 9:30-11:00, 9 цагаас 10 цаг хүртэл.
  const range = text.match(
    /(?<![\d:])(\d{1,2})(?::(\d{2}))?\s*(?:цагаас\s*|-\s*)(\d{1,2})(?::(\d{2}))?\s*(?:цаг\s*)?(?:хүртэл)?/u,
  );
  if (range) {
    const start = clock(range[1], range[2], text),
      end = clock(range[3], range[4], text);
    const valid = start !== null && end !== null && end > start && end - start <= 480;
    return {
      start,
      minutes: valid ? end - start : null,
      rest: text.replace(range[0], ' '),
      invalid: !valid,
      explicit: true,
    };
  }
  const match =
    text.match(
      /(?<![\d:])(\d{1,2})(?::(\d{2}))?\s*(цагаас|цагт|цагаар|цагийн үед|-?д)(?![\p{L}])/u,
    ) ||
    text.match(/(?<![\d:])(\d{1,2}):(\d{2})(?!\d)/u) ||
    text.match(
      /(?:өглөө(?:ний)?|орой(?:н)?|өдрийн|үдээс хойш|шөнө)\s+(\d{1,2})(?!\d|\s*(?:цаг|минут))/u,
    );
  if (!match) return { start: null, minutes: null, rest: text, invalid: false, explicit: false };
  const start = clock(match[1], match[2], text);
  return {
    start,
    minutes: null,
    rest: text.replace(match[0], ' '),
    invalid: start === null,
    explicit: true,
  };
}

export function extractDuration(text) {
  let rest = text;
  const half = text.match(/(?:(\d+)\s*цаг\s*)?хагас\s*(?:цаг)?/u);
  if (half)
    return { minutes: (half[1] ? +half[1] * 60 : 0) + 30, rest: text.replace(half[0], ' ') };
  let minutes = 0,
    found = false;
  rest = rest.replace(
    /(\d+(?:\.\d+)?)\s*(цаг|минут|мин)(?:ийн|ын|аар|ээр)?(?![\p{L}])/gu,
    (_match, value, unit) => {
      found = true;
      minutes += Number(value) * (unit === 'цаг' ? 60 : 1);
      return ' ';
    },
  );
  return { minutes: found ? Math.round(minutes) : null, rest };
}

export function taskTitle(text, activity) {
  let title = text
    .replace(
      /(?:өнөөдөр|маргааш|нөгөөдөр|өглөөний|өглөө|оройн|орой|өдрийн|үдээс хойш|шөнийн|шөнө)/gu,
      ' ',
    )
    .replace(
      /(?<![\p{L}])(?:би|надад|миний|нь|байна|байгаа|юм|шүү|уу|вэ|болго|болгоё|болгоорой|өөрчил|шилжүүл|нэм|нэмээрэй|нэмчих|нэмж|өгөөч|өгөөрэй|төлөвлөж|төлөвлө|гаргаарай|гарга|цагийн|цагаас|цагт|хүртэл|эхэлнэ|эхлэх|дуусна)(?![\p{L}])/gu,
      ' ',
    )
    .replace(/[\p{L}]+/gu, (word) => taskVerbForms[word] || schedulingVerbForms[word] || word)
    .replace(/[.!?;:]+$/u, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (
    activity &&
    (!title ||
      activity.patterns.some(
        (p) => title === p || title === `${p}тай` || title === `${p}тэй` || title === `${p} хийх`,
      ))
  )
    title = activity.title;
  if (activity?.title === 'Биеийн тамир') title = activity.title;
  if (!title) return activity?.title || '';
  return title[0].toLocaleUpperCase('mn') + title.slice(1, 180);
}
