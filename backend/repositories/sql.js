import { hasPlanContent } from '../services/plan-visibility.js';
import { validLearningPair } from '../services/learning-quality.js';
import { feedbackByMessage } from '../services/response-feedback.js';
import { randomUUID } from 'node:crypto';
import { database as db } from '../database.js';
import { upgradeTaskTiming } from '../services/task-time.js';

const now = () => new Date().toISOString();
const rows = async (sql, values = []) => (await db.query(sql, values)).rows;
const one = async (sql, values = []) => (await rows(sql, values))[0] || null;
const parseConversation = (row) =>
  row ? { ...row, revision: Number(row.revision), tasks: JSON.parse(row.tasks) } : null;
import { DEFAULT_SETTINGS } from '../settings.js';

await db.transaction(async () => {
  if (db.kind === 'postgres') await db.query('SELECT pg_advisory_xact_lock(734128901)');
  const schema = [
    "CREATE TABLE IF NOT EXISTS conversations (id TEXT PRIMARY KEY, owner TEXT NOT NULL, title TEXT NOT NULL, date TEXT NOT NULL, created_at TEXT NOT NULL, tasks TEXT NOT NULL DEFAULT '[]',revision INTEGER NOT NULL DEFAULT 0,draft TEXT NOT NULL DEFAULT '',updated_at TEXT)",
    'CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, role TEXT NOT NULL, content TEXT NOT NULL, input_mode TEXT NOT NULL, created_at TEXT NOT NULL,position BIGINT NOT NULL DEFAULT 0)',
    'CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, kind TEXT NOT NULL, payload TEXT NOT NULL, created_at TEXT NOT NULL,position BIGINT NOT NULL DEFAULT 0)',
    'CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY,google_sub TEXT NOT NULL UNIQUE,email TEXT NOT NULL,name TEXT NOT NULL,created_at TEXT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS auth_sessions (token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL,expires_at BIGINT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS auth_challenges (token_hash TEXT PRIMARY KEY,expires_at BIGINT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS user_settings (owner TEXT PRIMARY KEY,value TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 0,updated_at TEXT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS learning_examples (id TEXT PRIMARY KEY,owner TEXT NOT NULL,conversation_id TEXT NOT NULL,message_id TEXT NOT NULL,input_text TEXT NOT NULL,tasks TEXT NOT NULL,source TEXT NOT NULL,accepted INTEGER NOT NULL,created_at TEXT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS message_requests (conversation_id TEXT NOT NULL,request_key TEXT NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(conversation_id,request_key))',
    'CREATE INDEX IF NOT EXISTS conversations_owner ON conversations(owner)',
    'CREATE INDEX IF NOT EXISTS conversations_owner_date ON conversations(owner,date,created_at,id)',
    'CREATE INDEX IF NOT EXISTS message_requests_result ON message_requests(result_conversation_id)',
    'CREATE INDEX IF NOT EXISTS auth_sessions_user ON auth_sessions(user_id)',
    'CREATE INDEX IF NOT EXISTS messages_conversation ON messages(conversation_id,position)',
    'CREATE INDEX IF NOT EXISTS events_conversation ON events(conversation_id,position)',
    'CREATE INDEX IF NOT EXISTS examples_owner ON learning_examples(owner,accepted,created_at)',
  ];
  // Existing databases may not have the new columns yet; create tables before indexes.
  for (const sql of schema.filter((sql) => !sql.startsWith('CREATE INDEX'))) await db.query(sql);
  for (const [table, columns] of Object.entries({
    conversations: {
      revision: 'INTEGER NOT NULL DEFAULT 0',
      draft: "TEXT NOT NULL DEFAULT ''",
      updated_at: 'TEXT',
    },
    messages: { position: 'BIGINT NOT NULL DEFAULT 0' },
    events: { position: 'BIGINT NOT NULL DEFAULT 0' },
    message_requests: { result_conversation_id: 'TEXT' },
  })) {
    const existing = await db.columns(table);
    for (const [column, type] of Object.entries(columns))
      if (!existing.includes(column))
        await db.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  }
  for (const sql of schema.filter((sql) => sql.startsWith('CREATE INDEX'))) await db.query(sql);
  if (db.kind === 'sqlite')
    for (const table of ['messages', 'events'])
      await db.query(`UPDATE ${table} SET position=rowid WHERE position=0`);
  for (const row of await rows('SELECT id,tasks FROM conversations')) {
    const tasks = JSON.parse(row.tasks);
    if (tasks.every((t) => t.durationSource)) continue;
    const events = await rows(
      'SELECT kind,payload FROM events WHERE conversation_id=? ORDER BY position,created_at,id',
      [row.id],
    );
    await db.query('UPDATE conversations SET tasks=? WHERE id=?', [
      JSON.stringify(upgradeTaskTiming(tasks, events)),
      row.id,
    ]);
  }
});

export const repository = {
  transaction: (fn) => db.transaction(fn),
  async health() {
    await db.query('SELECT 1');
    return { database: db.kind, shared: db.kind === 'postgres' };
  },
  async upsertGoogleUser(profile) {
    const id = `user:${randomUUID()}`;
    const inserted = await db.query(
      'INSERT INTO users (id,google_sub,email,name,created_at) VALUES (?,?,?,?,?) ON CONFLICT(google_sub) DO NOTHING',
      [id, profile.sub, profile.email, profile.name, now()],
    );
    await db.query('UPDATE users SET email=?,name=? WHERE google_sub=?', [
      profile.email,
      profile.name,
      profile.sub,
    ]);
    return {
      user: await one('SELECT * FROM users WHERE google_sub=?', [profile.sub]),
      created: inserted.rowCount === 1,
    };
  },
  async createSession(hash, userId, expiry) {
    await db.query('DELETE FROM auth_sessions WHERE expires_at<=?', [Date.now()]);
    await db.query('INSERT INTO auth_sessions VALUES (?,?,?)', [hash, userId, expiry]);
  },
  session: (hash) =>
    one(
      'SELECT users.id,users.name,users.email FROM auth_sessions JOIN users ON users.id=auth_sessions.user_id WHERE token_hash=? AND expires_at>?',
      [hash, Date.now()],
    ),
  revokeSession: (hash) => db.query('DELETE FROM auth_sessions WHERE token_hash=?', [hash]),
  async challenge(hash, expiry) {
    await db.query('DELETE FROM auth_challenges WHERE expires_at<=?', [Date.now()]);
    await db.query('INSERT INTO auth_challenges VALUES (?,?)', [hash, expiry]);
  },
  async hasChallenge(hash) {
    return !!(await one(
      'SELECT token_hash FROM auth_challenges WHERE token_hash=? AND expires_at>?',
      [hash, Date.now()],
    ));
  },
  async consumeChallenge(hash) {
    return (
      (
        await db.query('DELETE FROM auth_challenges WHERE token_hash=? AND expires_at>?', [
          hash,
          Date.now(),
        ])
      ).rowCount === 1
    );
  },
  async claimLegacy(owner, userId) {
    if (/^[a-f0-9-]{36}$/.test(owner || ''))
      await db.query('UPDATE conversations SET owner=? WHERE owner=?', [userId, owner]);
  },
  async list(owner) {
    return (
      await rows(
        'SELECT conversations.*, EXISTS(SELECT 1 FROM messages WHERE conversation_id=conversations.id) AS has_messages FROM conversations WHERE owner=? ORDER BY created_at DESC,id DESC',
        [owner],
      )
    )
      .map((row) => {
        const { has_messages, ...plan } = row;
        return { ...parseConversation(plan), hasMessages: !!has_messages };
      })
      .filter((plan) => hasPlanContent(plan, plan.hasMessages))
      .map(({ hasMessages, ...plan }) => plan);
  },
  async remove(owner, id) {
    for (const table of ['messages', 'events', 'learning_examples'])
      await db.query(`DELETE FROM ${table} WHERE conversation_id=?`, [id]);
    await db.query(
      'DELETE FROM message_requests WHERE conversation_id=? OR result_conversation_id=?',
      [id, id],
    );
    await db.query('DELETE FROM conversations WHERE owner=? AND id=?', [owner, id]);
  },
  async findByDate(owner, date) {
    const row = await one(
      'SELECT id FROM conversations WHERE owner=? AND date=? ORDER BY created_at DESC,id DESC LIMIT 1',
      [owner, date],
    );
    return row ? this.get(owner, row.id) : null;
  },
  async get(owner, id) {
    const row = parseConversation(
      await one('SELECT * FROM conversations WHERE owner=? AND id=?', [owner, id]),
    );
    return row
      ? {
          ...row,
          messages: await rows(
            'SELECT * FROM messages WHERE conversation_id=? ORDER BY position,created_at,id',
            [id],
          ),
          feedback: feedbackByMessage(
            (
              await rows(
                "SELECT payload FROM events WHERE conversation_id=? AND kind='feedback' ORDER BY position",
                [id],
              )
            ).map((event) => JSON.parse(event.payload)),
          ),
        }
      : null;
  },
  async create(owner, date) {
    const id = randomUUID();
    await db.query(
      'INSERT INTO conversations (id,owner,title,date,created_at,tasks,updated_at) VALUES (?,?,?,?,?,?,?)',
      [id, owner, 'Шинэ төлөвлөгөө', date, now(), '[]', now()],
    );
    return this.get(owner, id);
  },
  async message(id, role, content, inputMode = 'text') {
    const position =
      Number(
        (await one('SELECT MAX(position) AS value FROM messages WHERE conversation_id=?', [id]))
          .value || 0,
      ) + 1;
    const messageId = randomUUID();
    await db.query(
      'INSERT INTO messages (id,conversation_id,role,content,input_mode,created_at,position) VALUES (?,?,?,?,?,?,?)',
      [messageId, id, role, content, inputMode, now(), position],
    );
    return messageId;
  },
  saveTasks: (id, tasks) =>
    db.query('UPDATE conversations SET tasks=?,updated_at=? WHERE id=?', [
      JSON.stringify(tasks),
      now(),
      id,
    ]),
  title: (id, title) =>
    db.query('UPDATE conversations SET title=?,updated_at=? WHERE id=?', [
      title.slice(0, 80),
      now(),
      id,
    ]),
  date: (id, date) =>
    db.query('UPDATE conversations SET date=?,updated_at=? WHERE id=?', [date, now(), id]),
  async event(id, kind, payload) {
    const position =
      Number(
        (await one('SELECT MAX(position) AS value FROM events WHERE conversation_id=?', [id]))
          .value || 0,
      ) + 1;
    await db.query(
      'INSERT INTO events (id,conversation_id,kind,payload,created_at,position) VALUES (?,?,?,?,?,?)',
      [randomUUID(), id, kind, JSON.stringify(payload), now(), position],
    );
  },
  async bump(owner, id, revision) {
    return (
      (
        await db.query(
          'UPDATE conversations SET revision=revision+1,updated_at=? WHERE owner=? AND id=? AND revision=?',
          [now(), owner, id, revision],
        )
      ).rowCount === 1
    );
  },
  async saveDraft(owner, id, draft, revision) {
    return (
      (
        await db.query(
          `UPDATE conversations SET draft=? WHERE owner=? AND id=?${revision === undefined ? '' : ' AND revision=?'}`,
          [draft, owner, id, ...(revision === undefined ? [] : [revision])],
        )
      ).rowCount === 1
    );
  },
  async requestSeen(id, key) {
    return !!(await one(
      'SELECT request_key FROM message_requests WHERE conversation_id=? AND request_key=?',
      [id, key],
    ));
  },
  async requestResult(owner, id, key) {
    const row = await one(
      'SELECT result_conversation_id FROM message_requests WHERE conversation_id=? AND request_key=?',
      [id, key],
    );
    return row ? this.get(owner, row.result_conversation_id || id) : null;
  },
  markRequest: (id, key, resultId = id) =>
    db.query(
      'INSERT INTO message_requests (conversation_id,request_key,created_at,result_conversation_id) VALUES (?,?,?,?)',
      [id, key, now(), resultId],
    ),
  async settings(owner) {
    const row = await one('SELECT * FROM user_settings WHERE owner=?', [owner]);
    return {
      ...DEFAULT_SETTINGS,
      ...(row ? JSON.parse(row.value) : {}),
      revision: row ? Number(row.revision) : 0,
    };
  },
  async saveSettings(owner, value, revision) {
    await db.query(
      'INSERT INTO user_settings (owner,value,revision,updated_at) VALUES (?,?,0,?) ON CONFLICT(owner) DO NOTHING',
      [owner, JSON.stringify(DEFAULT_SETTINGS), now()],
    );
    return (
      (
        await db.query(
          'UPDATE user_settings SET value=?,revision=revision+1,updated_at=? WHERE owner=? AND revision=?',
          [JSON.stringify(value), now(), owner, revision],
        )
      ).rowCount === 1
    );
  },
  async learn(owner, conversation, source, accepted = true) {
    const settings = await this.settings(owner);
    if (!settings.learningEnabled && accepted) return;
    const message = [...conversation.messages].reverse().find((m) => m.role === 'user');
    if (!message) return;
    await db.query(
      'UPDATE learning_examples SET accepted=0 WHERE owner=? AND conversation_id=? AND message_id=?',
      [owner, conversation.id, message.id],
    );
    if (accepted && validLearningPair(message.content, conversation.tasks))
      await db.query('INSERT INTO learning_examples VALUES (?,?,?,?,?,?,?,?,?)', [
        randomUUID(),
        owner,
        conversation.id,
        message.id,
        message.content,
        JSON.stringify(
          conversation.tasks.map(({ title, start, minutes }) => ({ title, start, minutes })),
        ),
        source,
        1,
        now(),
      ]);
  },
  async examples(owner) {
    const settings = await this.settings(owner);
    if (!settings.learningEnabled) return [];
    return (
      await rows(
        'SELECT input_text AS text,tasks,source FROM learning_examples WHERE owner=? AND accepted=1 ORDER BY created_at DESC LIMIT 100',
        [owner],
      )
    ).map((r) => ({ ...r, tasks: JSON.parse(r.tasks) }));
  },
  async exportExamples(owner) {
    return (
      await rows('SELECT * FROM learning_examples WHERE owner=? ORDER BY created_at,id', [owner])
    ).map((r) => ({ ...r, tasks: JSON.parse(r.tasks), accepted: r.accepted === 1 }));
  },
  async export(owner) {
    const conversations = await this.list(owner);
    return Promise.all(
      conversations.map(async (c) => ({
        ...(await this.get(owner, c.id)),
        events: (
          await rows(
            'SELECT * FROM events WHERE conversation_id=? ORDER BY position,created_at,id',
            [c.id],
          )
        ).map((e) => ({ ...e, payload: JSON.parse(e.payload) })),
      })),
    );
  },
};
