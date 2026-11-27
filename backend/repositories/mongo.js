import { initializeMongoSchema } from '../storage/schema.js';
import { randomUUID } from 'node:crypto';
import { database as mongo } from '../database.js';
import { DEFAULT_SETTINGS } from '../settings.js';
import { pack, unpack } from '../storage/codec.js';
import { validLearningPair } from '../services/learning-quality.js';
import { feedbackByMessage } from '../services/response-feedback.js';
const now = () => new Date().toISOString();
const collection = (name) => mongo.db.collection(name);
const opts = () => mongo.options();
const clean = (row) => {
  if (!row) return null;
  const { _id, hasDraft, ...rest } = row;
  return rest;
};
const readMessage = (row) => ({ ...clean(row), content: unpack(row.content) });
const readEvent = (row) => ({ ...clean(row), payload: unpack(row.payload) });
const readExample = (row) => ({
  ...clean(row),
  input_text: unpack(row.input_text),
  tasks: unpack(row.tasks),
  accepted: !!row.accepted,
});
await initializeMongoSchema(mongo.db);
async function append(name, id, document) {
  // Every application append is under a plan revision transaction. Unique positions
  // also prevent concurrent streams from silently interleaving.
  const previous = await collection(name).findOne(
    { conversation_id: id },
    { ...opts(), sort: { position: -1 } },
  );
  const key = randomUUID();
  await collection(name).insertOne(
    {
      _id: key,
      id: key,
      conversation_id: id,
      ...document,
      created_at: now(),
      position: (previous?.position || 0) + 1,
    },
    opts(),
  );
  return key;
}
export const repository = {
  transaction: (fn) => mongo.transaction(fn),
  async health() {
    await mongo.db.command({ ping: 1 });
    return { database: 'mongodb', shared: true };
  },
  async upsertGoogleUser(profile) {
    const id = `user:${randomUUID()}`;
    const result = await collection('users').updateOne(
      { google_sub: profile.sub },
      {
        $set: { email: profile.email, name: profile.name },
        $setOnInsert: { _id: id, id, created_at: now() },
      },
      { ...opts(), upsert: true },
    );
    return {
      user: clean(await collection('users').findOne({ google_sub: profile.sub }, opts())),
      created: result.upsertedCount === 1,
    };
  },
  async createSession(hash, userId, expiry) {
    await collection('auth_sessions').insertOne(
      { _id: hash, user_id: userId, expires_at: new Date(expiry) },
      opts(),
    );
  },
  async session(hash) {
    const session = await collection('auth_sessions').findOne(
      { _id: hash, expires_at: { $gt: new Date() } },
      opts(),
    );
    if (!session) return null;
    const user = await collection('users').findOne({ _id: session.user_id }, opts());
    return user ? { id: user.id, name: user.name, email: user.email } : null;
  },
  revokeSession: (hash) => collection('auth_sessions').deleteOne({ _id: hash }, opts()),
  challenge: (hash, expiry) =>
    collection('auth_challenges').insertOne({ _id: hash, expires_at: new Date(expiry) }, opts()),
  async hasChallenge(hash) {
    return !!(await collection('auth_challenges').findOne(
      { _id: hash, expires_at: { $gt: new Date() } },
      opts(),
    ));
  },
  async consumeChallenge(hash) {
    return (
      (
        await collection('auth_challenges').deleteOne(
          { _id: hash, expires_at: { $gt: new Date() } },
          opts(),
        )
      ).deletedCount === 1
    );
  },
  async claimLegacy(owner, userId) {
    if (/^[a-f0-9-]{36}$/.test(owner || ''))
      await collection('conversations').updateMany({ owner }, { $set: { owner: userId } }, opts());
  },
  async list(owner) {
    return collection('conversations')
      .aggregate(
        [
          { $match: { owner } },
          { $sort: { created_at: -1, id: -1 } },
          {
            $lookup: {
              from: 'messages',
              localField: 'id',
              foreignField: 'conversation_id',
              pipeline: [{ $limit: 1 }, { $project: { _id: 1 } }],
              as: 'hasMessages',
            },
          },
          {
            $match: {
              $or: [
                { 'hasMessages.0': { $exists: true } },
                { 'tasks.0': { $exists: true } },
                { hasDraft: true },
                { draft: { $regex: '\\S' } },
                { title: { $ne: 'Шинэ төлөвлөгөө' } },
              ],
            },
          },
          { $project: { _id: 0, draft: 0, hasDraft: 0, hasMessages: 0 } },
        ],
        opts(),
      )
      .toArray();
  },
  async remove(owner, id) {
    for (const name of ['messages', 'events', 'learning_examples'])
      await collection(name).deleteMany({ conversation_id: id }, opts());
    await collection('message_requests').deleteMany(
      { $or: [{ conversation_id: id }, { result_conversation_id: id }] },
      opts(),
    );
    await collection('conversations').deleteOne({ _id: id, owner }, opts());
  },
  async findByDate(owner, date) {
    const row = await collection('conversations').findOne(
      { owner, date },
      { ...opts(), sort: { created_at: -1, id: -1 } },
    );
    return row ? this.get(owner, row.id) : null;
  },
  async get(owner, id) {
    const row = clean(await collection('conversations').findOne({ _id: id, owner }, opts()));
    if (!row) return null;
    const messages = await collection('messages')
      .find({ conversation_id: id }, opts())
      .sort({ position: 1 })
      .toArray();
    const feedback = await collection('events')
      .find(
        { conversation_id: id, kind: 'feedback' },
        { ...opts(), projection: { payload: 1, position: 1 } },
      )
      .sort({ position: 1 })
      .toArray();
    return {
      ...row,
      draft: unpack(row.draft),
      messages: messages.map(readMessage),
      feedback: feedbackByMessage(feedback.map((event) => unpack(event.payload))),
    };
  },
  async create(owner, date) {
    const id = randomUUID();
    await collection('conversations').insertOne(
      {
        _id: id,
        id,
        owner,
        title: 'Шинэ төлөвлөгөө',
        date,
        created_at: now(),
        tasks: [],
        revision: 0,
        draft: '',
        updated_at: now(),
      },
      opts(),
    );
    return this.get(owner, id);
  },
  message: (id, role, content, inputMode = 'text') =>
    append('messages', id, { role, content: pack(content), input_mode: inputMode }),
  saveTasks: (id, tasks) =>
    collection('conversations').updateOne(
      { _id: id },
      { $set: { tasks, updated_at: now() } },
      opts(),
    ),
  title: (id, title) =>
    collection('conversations').updateOne(
      { _id: id },
      { $set: { title: title.slice(0, 80), updated_at: now() } },
      opts(),
    ),
  date: (id, date) =>
    collection('conversations').updateOne(
      { _id: id },
      { $set: { date, updated_at: now() } },
      opts(),
    ),
  event: (id, kind, payload) => append('events', id, { kind, payload: pack(payload) }),
  async bump(owner, id, revision) {
    return (
      (
        await collection('conversations').updateOne(
          { _id: id, owner, revision },
          { $inc: { revision: 1 }, $set: { updated_at: now() } },
          opts(),
        )
      ).modifiedCount === 1
    );
  },
  async saveDraft(owner, id, draft, revision) {
    return (
      (
        await collection('conversations').updateOne(
          { _id: id, owner, ...(revision === undefined ? {} : { revision }) },
          { $set: { draft: pack(draft), hasDraft: !!draft.trim() } },
          opts(),
        )
      ).matchedCount === 1
    );
  },
  async requestSeen(id, key) {
    return !!(await collection('message_requests').findOne(
      { conversation_id: id, request_key: key },
      opts(),
    ));
  },
  async requestResult(owner, id, key) {
    const row = await collection('message_requests').findOne(
      { conversation_id: id, request_key: key },
      opts(),
    );
    return row ? this.get(owner, row.result_conversation_id || id) : null;
  },
  markRequest: (id, key, resultId = id) =>
    collection('message_requests').insertOne(
      {
        conversation_id: id,
        request_key: key,
        result_conversation_id: resultId,
        created_at: now(),
      },
      opts(),
    ),
  async settings(owner) {
    const row = await collection('user_settings').findOne({ _id: owner }, opts());
    return { ...DEFAULT_SETTINGS, ...row?.value, revision: row?.revision || 0 };
  },
  async saveSettings(owner, value, revision) {
    return mongo.transaction(async () => {
      await collection('user_settings').updateOne(
        { _id: owner },
        { $setOnInsert: { owner, value: DEFAULT_SETTINGS, revision: 0, updated_at: now() } },
        { ...opts(), upsert: true },
      );
      return (
        (
          await collection('user_settings').updateOne(
            { _id: owner, revision },
            { $set: { value, updated_at: now() }, $inc: { revision: 1 } },
            opts(),
          )
        ).modifiedCount === 1
      );
    });
  },
  async learn(owner, conversation, source, accepted = true) {
    if (!(await this.settings(owner)).learningEnabled && accepted) return;
    const message = [...conversation.messages].reverse().find((m) => m.role === 'user');
    if (!message) return;
    const key = { owner, conversation_id: conversation.id, message_id: message.id };
    await collection('learning_examples').updateMany(key, { $set: { accepted: false } }, opts());
    if (accepted && validLearningPair(message.content, conversation.tasks)) {
      const id = randomUUID();
      await collection('learning_examples').insertOne(
        {
          _id: id,
          id,
          ...key,
          input_text: pack(message.content),
          tasks: pack(
            conversation.tasks.map(({ title, start, minutes }) => ({ title, start, minutes })),
          ),
          source,
          accepted: true,
          created_at: now(),
        },
        opts(),
      );
    }
  },
  async examples(owner) {
    if (!(await this.settings(owner)).learningEnabled) return [];
    return (
      await collection('learning_examples')
        .find({ owner, accepted: true }, opts())
        .sort({ created_at: -1 })
        .limit(100)
        .toArray()
    ).map((row) => ({
      text: unpack(row.input_text),
      tasks: unpack(row.tasks),
      source: row.source,
    }));
  },
  async exportExamples(owner) {
    return (
      await collection('learning_examples')
        .find({ owner }, opts())
        .sort({ created_at: 1, _id: 1 })
        .toArray()
    ).map(readExample);
  },
  async export(owner) {
    const plans = await this.list(owner);
    const result = [];
    for (const plan of plans)
      result.push({
        ...(await this.get(owner, plan.id)),
        events: (
          await collection('events')
            .find({ conversation_id: plan.id }, opts())
            .sort({ position: 1 })
            .toArray()
        ).map(readEvent),
      });
    return result;
  },
};
