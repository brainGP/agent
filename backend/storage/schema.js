export const mongoSchema = {
  users: [[{ google_sub: 1 }, { unique: true }]],
  conversations: [
    [{ owner: 1, created_at: -1, id: -1 }],
    [{ owner: 1, date: 1, created_at: -1, id: -1 }],
  ],
  messages: [[{ conversation_id: 1, position: 1 }, { unique: true }]],
  events: [
    [{ conversation_id: 1, position: 1 }, { unique: true }],
    [{ conversation_id: 1, kind: 1, position: 1 }],
  ],
  auth_sessions: [[{ expires_at: 1 }, { expireAfterSeconds: 0 }], [{ user_id: 1 }]],
  auth_challenges: [[{ expires_at: 1 }, { expireAfterSeconds: 0 }]],
  user_settings: [],
  learning_examples: [
    [{ owner: 1, accepted: 1, created_at: -1 }],
    [{ owner: 1, conversation_id: 1, message_id: 1 }],
    [{ conversation_id: 1 }],
  ],
  message_requests: [
    [{ conversation_id: 1, request_key: 1 }, { unique: true }],
    [{ result_conversation_id: 1 }],
  ],
};

function schemaFailure(error, operation) {
  const code = Number.isInteger(error.code) ? String(error.code) : 'unknown';
  let reason = 'Check the database user permissions and Atlas command support.';
  if (error.code === 13)
    reason = 'The database user needs readWrite permission on the application database.';
  else if (error.code === 18 || /authentication failed|bad auth/i.test(error.message || ''))
    reason = 'Database authentication failed. Check the database username and password.';
  else if (error.code === 11000)
    reason =
      'Existing duplicate records prevent a unique index. Existing records were not deleted.';
  else if ([85, 86].includes(error.code))
    reason =
      'An existing index has different options. Review its definition; no index was dropped.';
  else if (/not allowed|not supported|syntax is incorrect/i.test(error.message || ''))
    reason =
      'Atlas rejected this command or its options. Check the cluster tier and database permissions.';
  const failure = new Error(
    `MongoDB initialization failed during ${operation} (server code ${code}). ${reason}`,
    { cause: error },
  );
  failure.code = 'DATABASE_INITIALIZATION_FAILED';
  failure.name = 'DatabaseInitializationError';
  return failure;
}
export async function initializeMongoSchema(db) {
  for (const [name, indexes] of Object.entries(mongoSchema)) {
    try {
      // Use deployment defaults. Atlas manages storage-engine settings itself;
      // local setup/Compose already configure zstd at the mongod level.
      await db.createCollection(name);
    } catch (error) {
      if (error.code !== 48) throw schemaFailure(error, `collection creation: ${name}`);
    }
    for (const [key, options] of indexes) {
      try {
        await db.collection(name).createIndex(key, options || {});
      } catch (error) {
        throw schemaFailure(error, `index creation: ${name} (${Object.keys(key).join(', ')})`);
      }
    }
  }
}
