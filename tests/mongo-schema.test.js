import test from 'node:test';
import assert from 'node:assert/strict';
import { initializeMongoSchema } from '../backend/storage/schema.js';

test('collection initialization uses deployment defaults without custom storage engine options', async () => {
  const creates = [];
  let indexes = 0;
  await initializeMongoSchema({
    async createCollection(...args) {
      creates.push(args);
    },
    collection() {
      return {
        async createIndex() {
          indexes++;
        },
      };
    },
  });
  assert.equal(creates.length, 9);
  assert(creates.every((args) => args.length === 1));
  assert(indexes > 0);
});
test('existing collections are allowed while authorization failures identify the exact operation', async () => {
  const existing = Object.assign(new Error('exists'), { code: 48 });
  await initializeMongoSchema({
    async createCollection() {
      throw existing;
    },
    collection() {
      return { async createIndex() {} };
    },
  });
  await assert.rejects(
    initializeMongoSchema({
      async createCollection() {
        throw Object.assign(new Error('sensitive server reply'), { code: 13 });
      },
    }),
    (error) => {
      assert.equal(error.code, 'DATABASE_INITIALIZATION_FAILED');
      assert.match(error.message, /collection creation: users/);
      assert.match(error.message, /server code 13/);
      assert.match(error.message, /readWrite/);
      assert(!error.message.includes('sensitive'));
      return true;
    },
  );
});
test('index conflicts are reported without dropping indexes or exposing server replies', async () => {
  await assert.rejects(
    initializeMongoSchema({
      async createCollection() {},
      collection() {
        return {
          async createIndex() {
            throw Object.assign(new Error('private record data'), { code: 11000 });
          },
        };
      },
    }),
    (error) => {
      assert.match(error.message, /index creation: users/);
      assert.match(error.message, /duplicate/);
      assert(!error.message.includes('private record data'));
      return true;
    },
  );
});
