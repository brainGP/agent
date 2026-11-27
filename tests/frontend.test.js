import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM, VirtualConsole } from 'jsdom';
import { shiftDate, dateLabel } from '../frontend/src/lib/calendar.js';

async function frontend({
  authenticated = true,
  empty = false,
  routedReply = false,
  beforeRequest,
  samplePlans = [],
  onboardingComplete = true,
} = {}) {
  const html = '<!doctype html><html lang="mn"><body><div id="root"></div></body></html>';
  const code = await readFile('.build/frontend-fixture.js', 'utf8');
  const errors = [],
    virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (error) => errors.push(error.message));
  const dom = new JSDOM(html, {
    url: 'http://localhost:3000',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    virtualConsole,
  });
  const w = dom.window;
  let width = 1440,
    googleCallback,
    count = 0;
  const profile = { id: 'user-one', name: 'Билгүүн', email: 'test@example.com' };
  let user = authenticated ? profile : null;
  let settings = {
    timezone: 'Asia/Ulaanbaatar',
    dayStart: 540,
    breakMinutes: 10,
    learningEnabled: true,
    onboardingComplete,
    revision: 0,
  };
  const plans = new Map();
  if (!empty) {
    const id = '00000000-0000-4000-8000-000000000001';
    count = 1;
    plans.set(id, {
      id,
      title: 'Өдрийн ажил',
      date: new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Ulaanbaatar',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date()),
      revision: 1,
      draft: '',
      tasks: [],
      messages: [{ id: 'existing-message', role: 'user', content: 'Өдрийн ажил' }],
    });
  }
  for (const plan of samplePlans)
    plans.set(plan.id, {
      revision: 1,
      draft: '',
      messages: [{ id: `message-${plan.id}`, role: 'user', content: plan.title }],
      ...plan,
    });
  w.matchMedia = (query) => ({
    matches: Number(query.match(/max-width:\s*(\d+)px/)?.[1] || 0) >= width,
    addEventListener() {},
    removeEventListener() {},
  });
  w.HTMLElement.prototype.scrollTo = function () {};
  w.HTMLElement.prototype.scrollIntoView = function () {};
  w.HTMLElement.prototype.hasPointerCapture = () => false;
  w.HTMLElement.prototype.setPointerCapture = () => {};
  w.HTMLElement.prototype.releasePointerCapture = () => {};
  w.PointerEvent = w.MouseEvent;
  w.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  w.google = {
    accounts: {
      id: {
        initialize(options) {
          assert.equal(options.nonce, 'test-nonce');
          googleCallback = options.callback;
        },
        renderButton(host, options) {
          assert(options.width >= 200 && options.width <= 360);
          const button = w.document.createElement('button');
          button.textContent = 'Continue with Google';
          button.dataset.googleMode = options.text;
          button.onclick = () => googleCallback({ credential: 'test-credential' });
          host.append(button);
        },
        disableAutoSelect() {},
      },
    },
  };
  w.fetch = async (url, options = {}) => {
    if (!String(url).startsWith('/api')) return { ok: true };
    await beforeRequest?.(String(url), options);
    const body = options.body ? JSON.parse(options.body) : {};
    let value;
    if (url === '/api/auth/session') value = { user };
    else if (url === '/api/auth/config')
      value = { configured: true, clientId: 'test-client', nonce: 'test-nonce' };
    else if (url === '/api/auth/google') {
      user = profile;
      value = { user };
    } else if (url === '/api/auth/logout') {
      user = null;
      value = { ok: true };
    } else if (url === '/api/settings') {
      if (options.method === 'PUT') settings = { ...body, revision: settings.revision + 1 };
      value = settings;
    } else if (url === '/api/system')
      value = { model: { model: 'qwen3.5:2b', available: false }, database: 'sqlite' };
    else if (url === '/api/conversations' && options.method === 'POST') {
      const id = `00000000-0000-4000-8000-${String(++count).padStart(12, '0')}`;
      value = {
        id,
        title: 'Шинэ төлөвлөгөө',
        date: body.date,
        revision: 0,
        draft: '',
        messages: [],
        tasks: [],
      };
      plans.set(id, value);
    } else if (url === '/api/conversations') value = [...plans.values()].reverse();
    else {
      const match = String(url).match(/\/api\/conversations\/([^/]+)(?:\/(\w+))?/);
      const plan = plans.get(match?.[1]);
      if (!plan) throw new Error(`Unexpected mock request ${url}`);
      if (options.method === 'DELETE') {
        plans.delete(plan.id);
        value = { ok: true, id: plan.id };
      } else if (match[2] === 'draft') {
        plan.draft = body.draft;
        value = { ok: true };
      } else if (match[2] === 'messages') {
        if (routedReply) {
          const id = `00000000-0000-4000-8000-${String(++count).padStart(12, '0')}`;
          value = {
            id,
            title: 'Ном унших',
            date: '2026-12-01',
            revision: 1,
            draft: 'Дуусаагүй ноорог',
            messages: [
              { id: 'route-user', role: 'user', content: body.text },
              {
                id: 'route-assistant',
                role: 'assistant',
                content: '2026-12-01 өдрийн төлөвлөгөөнд орууллаа.',
              },
            ],
            tasks: [
              { id: 'routed-task', title: 'Ном унших', start: 720, minutes: null, done: false },
            ],
          };
          plans.set(id, value);
        } else {
          plan.title = body.text;
          plan.draft = '';
          plan.revision++;
          plan.messages.push(
            { id: `user-${plan.revision}`, role: 'user', content: body.text },
            { id: `assistant-${plan.revision}`, role: 'assistant', content: '10:00 · Фитнес явах' },
          );
          plan.tasks = [
            { id: 'task-one', title: 'Фитнес явах', start: 600, minutes: null, done: false },
          ];
          value = plan;
        }
      } else if (match[2] === 'tasks') {
        plan.revision++;
        plan.tasks = body.remove
          ? []
          : plan.tasks.map((task) => (task.id === body.id ? { ...task, ...body } : task));
        value = plan;
      } else if (match[2] === 'feedback') {
        plan.revision++;
        plan.feedback = {
          ...plan.feedback,
          [body.messageId]: { ...body, needsReview: body.rating === 'unhelpful' },
        };
        value = plan;
      } else if (options.method === 'PATCH') {
        Object.assign(plan, body, { revision: plan.revision + 1 });
        value = plan;
      } else value = plan;
    }
    return { ok: true, status: 200, json: async () => structuredClone(value) };
  };
  w.eval(code);
  const $ = (selector) => w.document.querySelector(selector);
  async function until(predicate) {
    for (let i = 0; i < 50; i++) {
      if (predicate()) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    assert.fail(`UI condition did not settle. ${errors.join('\n')}`);
  }
  async function clickText(text, scope = w.document) {
    const button = [...scope.querySelectorAll('button,[role=menuitem]')].find(
      (node) => node.textContent.trim() === text,
    );
    assert(button, `Missing action: ${text}`);
    button.click();
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
  function type(input, text) {
    const prototype =
      input.tagName === 'TEXTAREA' ? w.HTMLTextAreaElement.prototype : w.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(input, text);
    input.dispatchEvent(new w.Event('input', { bubbles: true }));
  }
  function pointer(element) {
    const event = new w.MouseEvent('pointerdown', { bubbles: true, button: 0, ctrlKey: false });
    Object.defineProperties(event, { pointerType: { value: 'mouse' }, pointerId: { value: 1 } });
    element.dispatchEvent(event);
  }
  async function closeDialog() {
    const dialog = $('[role=dialog]');
    if (dialog) {
      dialog.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await until(() => !$('[role=dialog]'));
    }
  }
  await until(() =>
    authenticated
      ? $('.composer') && !$('#message').disabled
      : $('.google-button-host button') &&
        $('.google-button-host').getAttribute('aria-busy') === 'false',
  );
  return {
    w,
    $,
    until,
    clickText,
    type,
    pointer,
    closeDialog,
    plans,
    get settings() {
      return settings;
    },
    mobile() {
      width = 390;
    },
    close() {
      assert.deepEqual(errors, []);
      dom.window.close();
    },
  };
}

test('clean Google auth switches sign-up mode and gates the workspace', async () => {
  const app = await frontend({ authenticated: false });
  try {
    assert.equal(app.$('.auth-tabs'), null);
    assert(app.$('.auth-preview'));
    assert.equal(app.$('.app-shell'), null);
    assert.equal(app.$('.auth-card h1').textContent, 'Нэвтрэх');
    await app.clickText('Бүртгүүлэх');
    await app.until(
      () =>
        app.$('.auth-card h1').textContent === 'Бүртгэл үүсгэх' &&
        app.$('.google-button-host button')?.dataset.googleMode === 'signup_with',
    );
    await app.clickText('Continue with Google');
    await app.until(() => app.$('.composer') && !app.$('#message').disabled);
    app.pointer(app.$('[aria-label="Миний бүртгэл"]'));
    await app.until(() => app.$('[role=menu]'));
    await app.clickText('Гарах');
    await app.until(() => app.$('.auth-card'));
    assert.equal(app.$('.app-shell'), null);
  } finally {
    app.close();
  }
});

test('planning preserves unknown duration and uses the task editing dialog', async () => {
  const app = await frontend();
  try {
    assert.equal(app.$('.sidebar-brand').textContent, 'API');
    assert.equal(app.$('.sidebar-brand svg'), null);
    app.$('[aria-label="Хуваарь нээх / хаах"]').click();
    app.type(app.$('#message'), '10 tsagt gym yvah');
    app
      .$('.composer')
      .dispatchEvent(new app.w.Event('submit', { bubbles: true, cancelable: true }));
    await app.until(() => app.$('.schedule-task') && !app.$('#message').disabled);
    assert.equal(app.$('.task-detail > span').textContent, '10:00');
    assert.equal(app.$('.task-detail input').value, '');
    app.pointer(app.$('.task-menu'));
    await app.until(() => app.$('[role=menu]'));
    await app.clickText('Засах');
    await app.until(() => app.$('[role=dialog] form'));
    const duration = app.$('[role=dialog] input[type=number]');
    assert.equal(duration.value, '');
    app.type(duration, '40');
    app
      .$('[role=dialog] form')
      .dispatchEvent(new app.w.Event('submit', { bubbles: true, cancelable: true }));
    await app.until(() => !app.$('[role=dialog]'));
    assert.equal(app.$('.task-detail > span').textContent, '10:00 – 10:40');
    app.$('[role=checkbox]').click();
    await app.until(() => app.$('.task-done'));
  } finally {
    app.close();
  }
});

test('command search, history, settings and mobile drawers retain their page flows', async () => {
  const app = await frontend();
  try {
    app.$('[aria-label="Төлөвлөгөө хайх"]').click();
    await app.until(() => app.$('[cmdk-input]'));
    app.type(app.$('[cmdk-input]'), 'no matching result');
    await app.until(() => app.w.document.body.textContent.includes('Илэрц олдсонгүй.'));
    await app.closeDialog();
    app.$('[aria-label="Тохиргоо"]').click();
    await app.until(() => app.$('.settings-page'));
    app.type(app.$('.setting-number input'), '15');
    app
      .$('.settings-page form')
      .dispatchEvent(new app.w.Event('submit', { bubbles: true, cancelable: true }));
    await app.until(
      () =>
        app.settings.breakMinutes === 15 &&
        app.$('.settings-save [role=status]').textContent.includes('хадгаллаа'),
    );
    app.$('[aria-label="Бүх төлөвлөгөө"]').click();
    await app.until(() => app.$('.history-page-item'));
    app.$('.history-open').click();
    await app.until(() => app.$('.composer') && !app.$('#message').disabled);
    app.mobile();
    app.$('[aria-label="Цэс нээх / эвхэх"]').click();
    await app.until(() => app.$('[role=dialog] .sidebar-brand'));
    await app.closeDialog();
    app.$('[aria-label="Хуваарь нээх / хаах"]').click();
    await app.until(() => app.$('[role=dialog] .schedule-content'));
    await app.closeDialog();
  } finally {
    app.close();
  }
});

const ricePlan = {
  id: '00000000-0000-4000-8000-000000000099',
  title: 'Оройн хоол',
  date: '2026-11-14',
  tasks: [
    {
      id: 'rice-task',
      title: 'Будаа агшаах',
      start: 600,
      minutes: null,
      done: false,
      category: 'personal',
    },
  ],
};

test('history search finds Latin task names and applies and clears validated filters', async () => {
  const app = await frontend({ samplePlans: [ricePlan] });
  try {
    app.$('[aria-label="Бүх төлөвлөгөө"]').click();
    await app.until(() => app.$('.history-search'));
    for (const query of ['Будаа', 'budaa', 'agshaah']) {
      app.type(app.$('.history-search'), query);
      await app.until(() => app.$('.history-match')?.textContent.includes('Будаа агшаах'));
      assert.equal(app.$('.history-open').textContent.trim(), 'Оройн хоол');
      assert.equal(app.$('[data-date][aria-pressed="true"]').dataset.date, ricePlan.date);
    }
    app.$('[aria-label="Хайлтын шүүлтүүр"]').click();
    await app.until(() => app.$('[aria-label="Шүүлтүүрийн эхлэх огноо"]'));
    app.type(app.$('[aria-label="Шүүлтүүрийн эхлэх огноо"]'), '2026-11-20');
    app.type(app.$('[aria-label="Шүүлтүүрийн дуусах огноо"]'), '2026-11-10');
    await app.until(() => app.$('[role=dialog] [role=alert]'));
    const apply = [...app.w.document.querySelectorAll('[role=dialog] button')].find(
      (node) => node.textContent === 'Шүүлтүүр хэрэглэх',
    );
    assert.equal(apply.disabled, true);
    app.type(app.$('[aria-label="Шүүлтүүрийн дуусах огноо"]'), '2026-11-30');
    await app.until(() => !apply.disabled);
    apply.click();
    await app.until(() => !app.$('[role=dialog]') && !app.$('.history-page-item'));
    app.$('[aria-label="Бүх шүүлтүүрийг цэвэрлэх"]').click();
    await app.until(() => app.$('.history-page-item'));
    assert.equal(app.$('.history-search').value, 'agshaah');
    app.$('[aria-label="Хайлтын шүүлтүүр"]').click();
    await app.until(() => app.$('[aria-label="Ажлын төлөв"]'));
    app.pointer(app.$('[aria-label="Ажлын төлөв"]'));
    await app.until(() => app.$('[role=listbox]'));
    const complete = [...app.w.document.querySelectorAll('[role=option]')].find((node) =>
      node.textContent.includes('Бүх ажил дууссан'),
    );
    complete.focus();
    complete.dispatchEvent(new app.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await app.until(() =>
      app.$('[aria-label="Ажлын төлөв"]').textContent.includes('Бүх ажил дууссан'),
    );
    await app.clickText('Шүүлтүүр хэрэглэх', app.$('[role=dialog]'));
    await app.until(() => !app.$('.history-page-item'));
    app.$('[aria-label="Бүх шүүлтүүрийг цэвэрлэх"]').click();
    await app.until(() => app.$('.history-page-item'));
  } finally {
    app.close();
  }
});

test('command menu searches task titles in Latin and Cyrillic and opens the matched plan', async () => {
  const app = await frontend({ samplePlans: [ricePlan] });
  try {
    app.$('[aria-label="Төлөвлөгөө хайх"]').click();
    await app.until(() => app.$('[cmdk-input]'));
    for (const query of ['Будаа', 'budaa', 'agshaah']) {
      app.type(app.$('[cmdk-input]'), query);
      await app.until(() => app.$('[cmdk-item]')?.textContent.includes('Будаа агшаах'));
      assert.equal(app.w.document.querySelectorAll('[cmdk-item]').length, 1);
    }
    app.$('[cmdk-item]').click();
    await app.until(
      () => app.w.location.pathname.endsWith(ricePlan.id) && !app.$('#message').disabled,
    );
    assert(app.$('.task-name').textContent.includes('Будаа агшаах'));
  } finally {
    app.close();
  }
});

test('calendar navigates months, opens a selected day and creates a plan on that date', async () => {
  const app = await frontend();
  try {
    app.$('[aria-label="Бүх төлөвлөгөө"]').click();
    await app.until(() => app.$('.calendar-grid'));
    assert.equal(app.w.document.querySelectorAll('.calendar-grid > div').length, 42);
    assert.equal(app.$('.history-item').textContent.trim(), 'Өдрийн ажил');
    assert.equal(app.$('.history-item small'), null);
    app.$('.calendar-plan').focus();
    await app.until(() => app.$('[data-radix-popper-content-wrapper]'));
    assert(
      app.$('[data-radix-popper-content-wrapper]').textContent.includes('Одоогоор ажил нэмээгүй.'),
    );
    app.$('.calendar-plan').blur();
    app.$('[aria-label="Дараах сар"]').click();
    await new Promise((resolve) => setTimeout(resolve, 40));
    const days = [...app.w.document.querySelectorAll('.calendar-grid > div > button')];
    const date = days[12].getAttribute('aria-label').split(',')[0];
    days[12].click();
    await app.until(() => app.$('.day-details').textContent.includes('Төлөвлөгөө нэмэх'));
    await app.clickText('Төлөвлөгөө нэмэх', app.$('.day-details'));
    await app.until(() => app.$('.composer') && !app.$('#message').disabled);
    assert.equal(app.plans.size, 1);
    app.type(app.$('#message'), '10 tsagt gym yvah');
    app
      .$('.composer')
      .dispatchEvent(new app.w.Event('submit', { bubbles: true, cancelable: true }));
    await app.until(() => app.plans.size === 2 && !app.$('#message').disabled);
    assert([...app.plans.values()].some((plan) => plan.date === date));
  } finally {
    app.close();
  }
});

test('settings provides labeled timezone and day-start choices', async () => {
  const app = await frontend();
  try {
    app.$('[aria-label="Тохиргоо"]').click();
    await app.until(() => app.$('.settings-page'));
    app.pointer(app.$('[aria-label="Цагийн бүс"]'));
    await app.until(() => app.$('[role=listbox]'));
    const option = [...app.w.document.querySelectorAll('[role=option]')].find((node) =>
      node.textContent.includes('Ховд'),
    );
    option.dispatchEvent(new app.w.MouseEvent('pointerup', { bubbles: true, button: 0 }));
    option.click();
    await app.until(() => app.$('[aria-label="Цагийн бүс"]').textContent.includes('Ховд'));
    app
      .$('.settings-page form')
      .dispatchEvent(new app.w.Event('submit', { bubbles: true, cancelable: true }));
    await app.until(() => app.settings.timezone === 'Asia/Hovd');
    assert(app.$('[aria-label="Өдрийн эхлэх цагийн сонголт"]'));
  } finally {
    app.close();
  }
});

for (const skip of [false, true]) {
  test(`new account preference modal supports ${skip ? 'skipping' : 'saving'} and stays dismissed`, async () => {
    const app = await frontend({ onboardingComplete: false });
    try {
      await app.until(() => app.$('[role=dialog] .setting-number input'));
      app.type(app.$('[role=dialog] .setting-number input'), '15');
      await app.clickText(skip ? 'Алгасах' : 'Хадгалаад эхлэх', app.$('[role=dialog]'));
      await app.until(() => !app.$('[role=dialog]') && app.settings.onboardingComplete);
      assert.equal(app.settings.breakMinutes, skip ? 10 : 15);
      app.$('[aria-label="Тохиргоо"]').click();
      await app.until(() => app.$('.settings-page'));
      assert.equal(app.$('[role=dialog]'), null);
      assert.equal(app.$('.setting-number input').value, skip ? '10' : '15');
    } finally {
      app.close();
    }
  });
}

test('likes approve the response and dislikes capture a specific problem without leaking to the next reply', async () => {
  const app = await frontend();
  try {
    const send = async () => {
      const before =
        [...app.plans.values()][0]?.messages.filter((message) => message.role === 'assistant')
          .length || 0;
      app.type(app.$('#message'), '10 tsagt gym yvah');
      app
        .$('.composer')
        .dispatchEvent(new app.w.Event('submit', { bubbles: true, cancelable: true }));
      await app.until(
        () =>
          ([...app.plans.values()][0]?.messages.filter((message) => message.role === 'assistant')
            .length || 0) > before &&
          app.$('[aria-label="Тустай байсан"]') &&
          !app.$('#message').disabled,
      );
    };
    await send();
    app.$('[aria-label="Тустай байсан"]').click();
    await app.until(
      () => app.$('[aria-label="Тустай байсан"]').getAttribute('aria-pressed') === 'true',
    );
    assert(
      app.$('.feedback-actions').parentElement.textContent.includes('Сайн хариу гэж хадгаллаа.'),
    );
    app.$('[aria-label="Сайжруулах хэрэгтэй"]').click();
    await app.until(() => app.$('[aria-label="Сайжруулах санал"]'));
    await app.clickText('Цаг буруу', app.$('[role=dialog]'));
    app.type(app.$('[aria-label="Сайжруулах санал"]'), '11 цаг гэж хэлсэн');
    await app.clickText('Санал илгээх', app.$('[role=dialog]'));
    await app.until(
      () =>
        !app.$('[role=dialog]') &&
        app.$('[aria-label="Сайжруулах хэрэгтэй"]').getAttribute('aria-pressed') === 'true',
    );
    const plan = [...app.plans.values()][0];
    assert(
      Object.values(plan.feedback).some(
        (item) => item.issue === 'timing' && item.comment === '11 цаг гэж хэлсэн',
      ),
    );
    await send();
    assert.equal(app.$('[aria-label="Тустай байсан"]').getAttribute('aria-pressed'), 'false');
    assert.equal(app.$('[aria-label="Сайжруулах хэрэгтэй"]').getAttribute('aria-pressed'), 'false');
  } finally {
    app.close();
  }
});

test('calendar arrows move selection and focus by day/week across month boundaries', async () => {
  const app = await frontend();
  try {
    app.$('[aria-label="Бүх төлөвлөгөө"]').click();
    await app.until(() => app.$('.calendar-grid'));
    const month = app.$('[aria-current="date"]').dataset.date.slice(0, 7);
    const date = `${month}-22`;
    app.$(`[data-date="${date}"]`).click();
    const key = (value) =>
      app.w.document.activeElement.dispatchEvent(
        new app.w.KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true }),
      );
    key('ArrowUp');
    await app.until(() => app.w.document.activeElement.dataset.date === `${month}-15`);
    assert.equal(app.$('[data-date][aria-pressed="true"]').dataset.date, `${month}-15`);
    key('ArrowDown');
    await app.until(() => app.w.document.activeElement.dataset.date === date);
    app.$(`[data-date="${month}-01"]`).click();
    key('ArrowLeft');
    const previous = shiftDate(`${month}-01`, -1);
    await app.until(() => app.w.document.activeElement.dataset.date === previous);
    assert.equal(app.$('[data-date][tabindex="0"]').dataset.date, previous);
    key('Enter');
    await app.until(() => app.$('.composer') && !app.$('#message').disabled);
    assert.equal(app.w.location.search, `?date=${previous}`);
    assert.equal(app.plans.size, 1);
  } finally {
    app.close();
  }
});

test('double-clicking a date starts an unsaved plan with a matching date heading', async () => {
  const app = await frontend();
  try {
    app.$('[aria-label="Бүх төлөвлөгөө"]').click();
    await app.until(() => app.$('.calendar-grid'));
    app.$('[aria-label="Өмнөх сар"]').click();
    await new Promise((resolve) => setTimeout(resolve, 30));
    const day = [...app.w.document.querySelectorAll('[data-date]')].find((button) =>
      button.dataset.date.endsWith('-14'),
    );
    const date = day.dataset.date;
    day.click();
    day.dispatchEvent(new app.w.MouseEvent('dblclick', { bubbles: true, detail: 2 }));
    await app.until(() => app.$('.composer') && !app.$('#message').disabled);
    assert.equal(app.w.location.pathname, '/plan/new');
    assert.equal(app.w.location.search, `?date=${date}`);
    assert.equal(app.$('.empty-heading h1').textContent, `${dateLabel(date)}-нд юу төлөвлөх вэ?`);
    assert(app.$('.empty-heading p').textContent.includes(dateLabel(date, { year: 'numeric' })));
    assert.equal(app.plans.size, 1);
  } finally {
    app.close();
  }
});

test('selected days with existing plans still offer another plan for that date', async () => {
  const app = await frontend();
  try {
    const count = app.plans.size;
    app.$('[aria-label="Бүх төлөвлөгөө"]').click();
    await app.until(() => app.$('.history-page-item'));
    const date = app.$('[data-date][aria-pressed="true"]').dataset.date;
    await app.clickText('Төлөвлөгөө нэмэх', app.$('.day-details'));
    await app.until(() => app.$('.composer') && !app.$('#message').disabled);
    assert.equal(app.w.location.search, `?date=${date}`);
    assert.equal(app.plans.size, count);
  } finally {
    app.close();
  }
});

test('blank plans stay local until the first message is submitted', async () => {
  const app = await frontend({ empty: true });
  try {
    assert.equal(app.plans.size, 0);
    assert.equal(app.$('.history-item'), null);
    await app.clickText('Шинэ төлөвлөгөө');
    await app.until(() => !app.$('#message').disabled);
    assert.equal(app.plans.size, 0);
    app.type(app.$('#message'), '10 tsagt gym yvah');
    await new Promise((resolve) => setTimeout(resolve, 650));
    assert.equal(app.plans.size, 0);
    app
      .$('.composer')
      .dispatchEvent(new app.w.Event('submit', { bubbles: true, cancelable: true }));
    await app.until(
      () => app.plans.size === 1 && app.$('.schedule-task') && !app.$('#message').disabled,
    );
    assert(app.$('.history-item'));
    await app.clickText('Шинэ төлөвлөгөө');
    await app.until(() => !app.$('#message').disabled && app.$('#message').value === '');
    assert.equal(app.plans.size, 1);
  } finally {
    app.close();
  }
});

for (const failure of [false, true]) {
  test(`reply skeleton follows the real request and clears on ${failure ? 'failure' : 'success'}`, async () => {
    let finish, fail;
    const gate = new Promise((resolve, reject) => {
      finish = resolve;
      fail = reject;
    });
    const app = await frontend({
      empty: true,
      beforeRequest: (url) => (url.endsWith('/messages') ? gate : undefined),
    });
    try {
      const text = '10 tsagt gym yvah';
      app.type(app.$('#message'), text);
      app
        .$('.composer')
        .dispatchEvent(new app.w.Event('submit', { bubbles: true, cancelable: true }));
      await app.until(() => app.$('.pending-reply .skeleton'));
      assert(app.$('.pending-reply').textContent.includes(text));
      assert.equal(app.$('.pending-reply [role=status]').getAttribute('aria-busy'), 'true');
      assert.equal(app.$('#message').disabled, true);
      if (failure) fail(new Error('Түр алдаа гарлаа'));
      else finish();
      await app.until(() => !app.$('.pending-reply') && !app.$('#message').disabled);
      if (failure) {
        assert.equal(app.$('#message').value, text);
        assert(app.$('[role=alert]').textContent.includes('Түр алдаа гарлаа'));
      } else {
        assert.equal(app.$('#message').value, '');
        assert.equal(
          [...app.w.document.querySelectorAll('.chat-message.user')].filter((node) =>
            node.textContent.includes(text),
          ).length,
          1,
        );
      }
    } finally {
      finish();
      app.close();
    }
  });
}

test('sidebar plan menu renames and confirms deletion without creating a replacement', async () => {
  const app = await frontend();
  try {
    app.pointer(app.$('.plan-actions-trigger'));
    await app.until(() => app.$('[role=menu]'));
    await app.clickText('Нэр солих');
    await app.until(() => app.$('[role=dialog] input'));
    app.type(app.$('[aria-label="Төлөвлөгөөний нэр"]'), 'Миний төлөвлөгөө');
    app
      .$('[role=dialog] form')
      .dispatchEvent(new app.w.Event('submit', { bubbles: true, cancelable: true }));
    await app.until(() => !app.$('[role=dialog]'));
    assert.equal(app.$('.history-item').textContent.trim(), 'Миний төлөвлөгөө');
    app.pointer(app.$('.plan-actions-trigger'));
    await app.until(() => app.$('[role=menu]'));
    const remove = [...app.w.document.querySelectorAll('[role=menuitem]')].find(
      (node) => node.textContent.trim() === 'Устгах',
    );
    assert(remove.className.includes('text-red-600'));
    remove.click();
    await app.until(() => app.$('[role=dialog] form'));
    await app.clickText('Болих', app.$('[role=dialog]'));
    assert.equal(app.plans.size, 1);
    app.pointer(app.$('.plan-actions-trigger'));
    await app.until(() => app.$('[role=menu]'));
    await app.clickText('Устгах');
    await app.until(() => app.$('[role=dialog] form'));
    app
      .$('[role=dialog] form')
      .dispatchEvent(new app.w.Event('submit', { bubbles: true, cancelable: true }));
    await app.until(
      () => !app.$('[role=dialog]') && app.plans.size === 0 && !app.$('#message').disabled,
    );
    assert.equal(app.$('.history-item'), null);
    assert(app.$('.app-shell').classList.contains('plan-hidden'));
  } finally {
    app.close();
  }
});

test('schedule starts closed and its toggle preserves the chosen state across blank plans', async () => {
  const app = await frontend();
  try {
    const toggle = () => app.$('[aria-label="Хуваарь нээх / хаах"]');
    assert.equal(toggle().getAttribute('aria-expanded'), 'false');
    assert(app.$('.desktop-schedule').hidden);
    await app.clickText('Шинэ төлөвлөгөө');
    await app.until(() => !app.$('#message').disabled);
    assert.equal(toggle().getAttribute('aria-expanded'), 'false');
    toggle().click();
    await app.until(() => toggle().getAttribute('aria-expanded') === 'true');
    await app.clickText('Шинэ төлөвлөгөө');
    await app.until(() => !app.$('#message').disabled);
    assert.equal(toggle().getAttribute('aria-expanded'), 'true');
    toggle().click();
    await app.until(() => toggle().getAttribute('aria-expanded') === 'false');
    app.mobile();
    toggle().click();
    await app.until(() => app.$('[role=dialog] .schedule-content'));
    assert.equal(toggle().getAttribute('aria-expanded'), 'true');
    await app.closeDialog();
    assert.equal(toggle().getAttribute('aria-expanded'), 'false');
  } finally {
    app.close();
  }
});

test('a dated response opens the target plan and retains its unsent draft', async () => {
  const app = await frontend({ routedReply: true });
  try {
    app.type(app.$('#message'), 'margaash 12 tsagaas nom unshina');
    app
      .$('.composer')
      .dispatchEvent(new app.w.Event('submit', { bubbles: true, cancelable: true }));
    await app.until(
      () => app.w.location.pathname.endsWith('000000000002') && !app.$('#message').disabled,
    );
    assert.equal(app.$('#message').value, 'Дуусаагүй ноорог');
    const target = app.plans.get('00000000-0000-4000-8000-000000000002');
    assert.equal(target.date, '2026-12-01');
    assert(!app.$('.app-shell').classList.contains('plan-hidden'));
    assert.equal(app.$('[aria-label="Хуваарь нээх / хаах"]').getAttribute('aria-expanded'), 'true');
    await new Promise((resolve) => setTimeout(resolve, 650));
    assert.equal(target.draft, 'Дуусаагүй ноорог');
  } finally {
    app.close();
  }
});

for (const compact of [false, true]) {
  test(`adding a task opens the ${compact ? 'mobile drawer' : 'desktop schedule'} and still allows closing`, async () => {
    const app = await frontend({ empty: true });
    try {
      if (compact) app.mobile();
      const toggle = () => app.$('[aria-label="Хуваарь нээх / хаах"]');
      assert.equal(toggle().getAttribute('aria-expanded'), 'false');
      app.type(app.$('#message'), '10 tsagt gym yvah');
      app
        .$('.composer')
        .dispatchEvent(new app.w.Event('submit', { bubbles: true, cancelable: true }));
      await app.until(() => toggle().getAttribute('aria-expanded') === 'true');
      if (compact) {
        await app.until(() => app.$('[role=dialog] .schedule-task'));
        await app.closeDialog();
      } else {
        assert.equal(app.$('.desktop-schedule').hidden, false);
        toggle().click();
      }
      await app.until(() => toggle().getAttribute('aria-expanded') === 'false');
    } finally {
      app.close();
    }
  });
}
