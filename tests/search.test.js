import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSearchIndex,
  searchPlans,
  searchTextScore,
  DEFAULT_FILTERS,
  normalizeSearch,
} from '../frontend/src/lib/search.js';

const plans = [
  {
    id: 'rice',
    title: 'Оройн хоол',
    date: '2026-11-22',
    tasks: [
      { id: 'rice-task', title: 'Будаа агшаах', category: 'personal', start: 600, done: false },
    ],
  },
  {
    id: 'rice-old',
    title: 'Будаа агшаах',
    date: '2026-11-14',
    tasks: [{ title: 'Будаа агшаах', category: 'personal', done: true }],
  },
  {
    id: 'study',
    title: 'Шалгалтын бэлтгэл',
    date: '2026-11-23',
    tasks: [{ title: 'Математик давтах', category: 'study', done: false }],
  },
  {
    id: 'mixed',
    title: 'Миний өдөр',
    date: '2026-11-22',
    tasks: [
      { title: 'Дасгал хийх', category: 'health', done: true },
      { title: 'Ном унших', category: 'personal', done: false },
    ],
  },
  { id: 'empty', title: 'Тэмдэглэл', date: '2026-11-22', tasks: [] },
];
const index = createSearchIndex(plans);
for (const query of [
  'Будаа',
  'budaa',
  'agshaah',
  'агшаах',
  'БУДАА АГШААХ',
  'буdaa агshaah',
  'buda agshah',
  'agshaakh',
  'budaaagshaah',
]) {
  test(`search finds Cyrillic task with ${query}`, () => {
    const results = searchPlans(index, query);
    assert.deepEqual(new Set(results.map(({ plan }) => plan.id)), new Set(['rice', 'rice-old']));
    assert.equal(results.find(({ plan }) => plan.id === 'rice').matchedTask.title, 'Будаа агшаах');
  });
}
test('search ranks exact matches over small typos and requires every word', () => {
  assert(searchTextScore('Будаа агшаах', 'agshaah') > searchTextScore('Будаа агшаах', 'aghsah'));
  assert(searchTextScore('Будаа агшаах', 'aghsah') > 0);
  assert.equal(searchPlans(index, 'budaa математик').length, 0);
  assert.equal(searchPlans(index, '2026-11-24').length, 0);
  assert.equal(searchPlans(index, 'zzzzzz').length, 0);
});
test('date, category and completion filters combine without matching unrelated tasks', () => {
  const filtered = (overrides, query = '') =>
    searchPlans(index, query, { ...DEFAULT_FILTERS, ...overrides }).map(({ plan }) => plan.id);
  assert.deepEqual(
    filtered(
      { from: '2026-11-22', to: '2026-11-22', status: 'pending', category: 'personal' },
      'budaa',
    ),
    ['rice'],
  );
  assert.deepEqual(filtered({ status: 'complete' }), ['rice-old']);
  assert.deepEqual(filtered({ status: 'pending', category: 'health' }), []);
  assert.deepEqual(filtered({ category: 'study' }), ['study']);
  assert.deepEqual(filtered({ from: '2026-11-23', to: '2026-11-22' }), []);
  assert.equal(filtered({ sort: 'oldest' })[0], 'rice-old');
  assert.equal(filtered({ sort: 'newest' })[0], 'study');
});
test('empty search preserves input order and original data stays unchanged', () => {
  const original = JSON.stringify(plans);
  assert.deepEqual(
    searchPlans(index).map(({ plan }) => plan.id),
    plans.map((plan) => plan.id),
  );
  searchPlans(index, 'budaa');
  assert.equal(JSON.stringify(plans), original);
  assert.equal(normalizeSearch('Будаа агшаах'), normalizeSearch('budaa agshaah'));
  assert(searchTextScore('Тохиргоо settings', 'tohirgoo') > 0);
});
