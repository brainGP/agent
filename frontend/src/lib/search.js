// Search-only folding: never changes saved Mongolian text or task titles.
const cyrillic = {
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
const aliases = {
  gym: 'fitnes',
  fitness: 'fitnes',
  tuluvluguu: 'tolovlogoo',
  tolovlogoo: 'tolovlogoo',
  huvaari: 'huvaari',
  settings: 'tohirgoo',
  history: 'tuuh',
};
export const DEFAULT_FILTERS = {
  from: '',
  to: '',
  status: 'all',
  category: 'all',
  sort: 'relevance',
};

export function normalizeSearch(text = '') {
  return text
    .normalize('NFKC')
    .toLocaleLowerCase('mn')
    .replace(/[а-яөүё]/gu, (letter) => cyrillic[letter] ?? letter)
    .replace(/[a-z]+/gu, (word) => aliases[word] || word)
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/kh/g, 'h')
    .replace(/w/g, 'v')
    .replace(/y/g, 'i')
    .replace(/([a-z])\1+/g, '$1')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}
function field(text) {
  const normalized = normalizeSearch(text);
  return {
    normalized,
    compact: normalized.replace(/\s+/g, '').replace(/([a-z])\1+/g, '$1'),
    tokens: normalized.split(' ').filter(Boolean),
  };
}
// One insertion/deletion/substitution or adjacent transposition; bounded to
// longer alphabetic words so clock times and short names are never guessed.
function nearWord(a, b) {
  if (a.length < 5 || b.length < 5 || /\d/.test(a + b) || Math.abs(a.length - b.length) > 1)
    return false;
  let i = 0,
    j = 0,
    edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a[i] === b[j + 1] && a[i + 1] === b[j]) {
      i += 2;
      j += 2;
    } else if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + Number(i < a.length || j < b.length) <= 1;
}
function tokenScore(token, target) {
  if (target.tokens.includes(token)) return 100;
  if (target.tokens.some((word) => word.startsWith(token))) return 75;
  if (target.normalized.includes(token)) return 55;
  if (token.length >= 5 && target.compact.includes(token)) return 50;
  if (target.tokens.some((word) => nearWord(token, word))) return 25;
  return 0;
}
export function searchTextScore(text, query) {
  const tokens = normalizeSearch(query).split(' ').filter(Boolean);
  if (!tokens.length) return 1;
  const target = field(text),
    scores = tokens.map((token) => tokenScore(token, target));
  return scores.every(Boolean) ? scores.reduce((a, b) => a + b, 0) : 0;
}
export function createSearchIndex(plans) {
  return plans.map((plan, order) => ({
    plan,
    order,
    title: field(plan.title),
    date: field(plan.date),
    tasks: (plan.tasks || []).map((task) => ({ task, ...field(task.title) })),
  }));
}
export function searchPlans(index, query = '', filters = DEFAULT_FILTERS) {
  const tokens = normalizeSearch(query).split(' ').filter(Boolean);
  const results = [];
  for (const record of index) {
    const { plan } = record,
      tasks = plan.tasks || [];
    if ((filters.from && plan.date < filters.from) || (filters.to && plan.date > filters.to))
      continue;
    if (filters.status === 'complete' && (!tasks.length || !tasks.every((task) => task.done)))
      continue;
    const eligible = record.tasks.filter(
      ({ task }) =>
        (filters.category === 'all' || !filters.category || task.category === filters.category) &&
        (filters.status !== 'pending' || !task.done),
    );
    if (
      (filters.status === 'pending' || (filters.category && filters.category !== 'all')) &&
      !eligible.length
    )
      continue;
    const scores = tokens.map((token) =>
      Math.max(
        tokenScore(token, record.title) * 1.2,
        tokenScore(token, record.date),
        ...eligible.map((task) => tokenScore(token, task)),
      ),
    );
    if (scores.some((score) => !score)) continue;
    const matchedTask = tokens.length
      ? eligible
          .map((task) => ({
            ...task,
            score: tokens.reduce((sum, token) => sum + tokenScore(token, task), 0),
          }))
          .sort((a, b) => b.score - a.score)
          .find((task) => task.score > 0)?.task
      : null;
    results.push({
      plan,
      matchedTask,
      order: record.order,
      score: scores.reduce((a, b) => a + b, 0),
    });
  }
  return results.sort((a, b) =>
    filters.sort === 'oldest'
      ? a.plan.date.localeCompare(b.plan.date) || a.order - b.order
      : filters.sort === 'newest'
        ? b.plan.date.localeCompare(a.plan.date) || a.order - b.order
        : b.score - a.score || a.order - b.order,
  );
}
export function activeFilterCount(filters) {
  return Object.keys(DEFAULT_FILTERS).filter((key) => filters[key] !== DEFAULT_FILTERS[key]).length;
}
